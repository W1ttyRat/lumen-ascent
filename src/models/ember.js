// Infernal enemies: imp, emberknight, hellhound, warlord (boss).
// Bodies are sculpted as smooth-blended distance fields, polygonised once per type (surface nets) and skinned to a
// small skeleton, so there are no joint gaps. Animation = pose keyframes + procedural locomotion + 2-bone IK.
import * as THREE from 'three';
import { clamp, lerp, smoothstep, damp, wrapAngle, rng, noise3 } from '../util.js';

const { sin, cos, abs, min, max, PI, exp, sqrt, floor, ceil } = Math;
const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const mixv = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const add3 = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const swapLR = (n) => (n.endsWith('L') ? n.slice(0, -1) + 'R' : n.endsWith('R') ? n.slice(0, -1) + 'L' : n);

/* ------------------------------------------------------------------ rig ------------------------------------------------------------------ */
// def: [name, parent, [x,y,z] bind position in model space, optional rest rotation (bind -> neutral pose)]
class Rig {
  constructor(defs, scale = 1) {
    this.scale = scale; this.bones = []; this.id = {};
    for (const [name, parent, pos, rest] of defs) {
      const p = parent ? this.bones[this.id[parent]] : null;
      const q = rest ? new THREE.Quaternion().setFromUnitVectors(v3(rest).normalize(), new THREE.Vector3(0, -1, 0)) : p ? p.R.clone() : new THREE.Quaternion();
      this.id[name] = this.bones.length;
      this.bones.push({ name, parent: p ? this.id[parent] : -1, h: pos, pos: v3(pos).multiplyScalar(scale), off: v3(pos).multiplyScalar(scale).sub(p ? p.pos : new THREE.Vector3()), R: q });
    }
    this.legs = []; this.arms = []; this.chan = {}; this.nc = 0;
  }
  p(n) { return this.bones[this.id[n]].h; }
  finish(extra = []) {
    const skip = new Set();
    for (const l of this.legs) l.bones.forEach((b) => skip.add(b));
    for (const l of this.arms) { skip.add(l.bones[0]); skip.add(l.bones[1]); if (l.mode !== 'fk') skip.add(l.bones[2]); }
    const add = (n) => { this.chan[n] = this.nc; this.nc += 3; };
    this.bones.forEach((b) => { b.ch = -1; if (!skip.has(b.name)) { b.ch = this.nc; add(b.name); } });
    ['pos', 'heat', ...extra].forEach(add);
    for (const l of this.legs) { add('foot' + l.id); add('toe' + l.id); }
    for (const l of this.arms) { add('arm' + l.id); add('el' + l.id); if (l.mode !== 'fk') add('dir' + l.id); }
    const X = new THREE.Vector3(), O = new THREE.Vector3();
    for (const l of [...this.legs, ...this.arms]) {
      const [a, b, c] = l.bones.map((n) => this.bones[this.id[n]]); l.ix = [this.id[l.bones[0]], this.id[l.bones[1]], this.id[l.bones[2]]];
      const A = b.off.clone().applyQuaternion(a.R), B = c.off.clone().applyQuaternion(b.R);
      l.L1 = A.length(); l.L2 = B.length(); l.poleV = v3(l.pole).normalize();
      const u = A.clone().add(B).normalize(); const n = X.crossVectors(u, l.poleV).normalize().clone();
      l.q1 = basisQ(A.normalize(), n, new THREE.Quaternion()).invert(); l.q2 = basisQ(B.normalize(), n, new THREE.Quaternion()).invert();
      this.bones[l.ix[0]].ik = l;
      if (l.pivot) { l.pivotV = v3(l.pivot).multiplyScalar(this.scale); l.ank = c.pos.clone().sub(l.pivotV); }
    }
    return this;
  }
}
const _m = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
function basisQ(dir, n, out) { _y.copy(dir); _x.copy(n).addScaledVector(_y, -n.dot(_y)).normalize(); _z.crossVectors(_x, _y); return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z)); }

/* ------------------------------------------------------------- distance-field sculpting --------------------------------------------------- */
class Sculpt {
  constructor(rig, o) { this.rig = rig; this.o = { k: 0.03, soft: 0.03, noise: 0, nf: 10, ao: 0.08, ...o }; this.prims = []; this.st = { col: [0.2, 0.05, 0.03], fx: [0, 0, 0.7, 0] }; }
  style(col, fx) { this.st = { col, fx }; return this; }
  _push(p, o) { const s = { ...this.st, k: this.o.k, ...o }; this.prims.push({ ...p, col: s.col, fx: s.fx, k: s.k, cut: !!s.cut, paint: s.paint !== undefined ? s.paint : !s.cut, w: s.w ?? 1, soft: s.soft || this.o.soft }); }
  _bone(b) { return b === null ? -1 : this.rig.id[b]; }
  cone(bone, a, b, ra, rb = ra, o = {}) {
    this._push({ t: 0, bone: this._bone(bone), a, b, d: add3(b, a, -1), l2: (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 + (b[2] - a[2]) ** 2 + 1e-9, ra, rb, c: mixv(a, b, 0.5), R: Math.hypot(...add3(b, a, -1)) / 2 + max(ra, rb) }, o);
    if (o.mir) this.cone(bone && swapLR(bone), [-a[0], a[1], a[2]], [-b[0], b[1], b[2]], ra, rb, { ...o, mir: false }); return this;
  }
  ell(bone, c, r, o = {}) {
    const rot = o.rot || [0, 0, 0], m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot, 'YXZ')).elements;
    this._push({ t: 1, bone: this._bone(bone), c, r, m: [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]], R: max(...r) }, o);
    if (o.mir) this.ell(bone && swapLR(bone), [-c[0], c[1], c[2]], r, { ...o, rot: [rot[0], -rot[1], -rot[2]], mir: false }); return this;
  }
  d1(p, x, y, z) {
    if (p.t === 0) {
      const px = x - p.a[0], py = y - p.a[1], pz = z - p.a[2]; let t = (px * p.d[0] + py * p.d[1] + pz * p.d[2]) / p.l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = px - p.d[0] * t, qy = py - p.d[1] * t, qz = pz - p.d[2] * t; return sqrt(qx * qx + qy * qy + qz * qz) - (p.ra + (p.rb - p.ra) * t);
    }
    const dx = x - p.c[0], dy = y - p.c[1], dz = z - p.c[2], m = p.m, r = p.r;
    const a = (dx * m[0] + dy * m[1] + dz * m[2]) / r[0], b = (dx * m[3] + dy * m[4] + dz * m[5]) / r[1], c = (dx * m[6] + dy * m[7] + dz * m[8]) / r[2];
    const k0 = sqrt(a * a + b * b + c * c), k1 = sqrt((a / r[0]) ** 2 + (b / r[1]) ** 2 + (c / r[2]) ** 2); return k1 < 1e-6 ? -min(r[0], r[1], r[2]) : k0 * (k0 - 1) / k1;
  }
  field(list, x, y, z) {
    let d = 1e3;
    for (let i = 0; i < list.length; i++) {
      const p = list[i], e = this.d1(p, x, y, z), k = p.k;
      if (p.cut) { const h = max(k - abs(d + e), 0) / k; d = max(d, -e) + h * h * k * 0.25; } else { const h = max(k - abs(d - e), 0) / k; d = min(d, e) - h * h * k * 0.25; }
    }
    return d;
  }
  fine(list, x, y, z) { const f = this.o.nf, n = this.o.noise; return this.field(list, x, y, z) + (n ? n * (noise3(x * f, y * f, z * f) + 0.5 * noise3(x * f * 2.3 + 7, y * f * 2.3, z * f * 2.3)) : 0); }
  // box: only polygonise inside; hole: skip inside
  mesh(cell, { box, hole } = {}) {
    let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const p of this.prims) if (!p.cut) for (let i = 0; i < 3; i++) {
      const a = p.t ? p.c[i] - p.R : min(p.a[i] - p.ra, p.b[i] - p.rb), b = p.t ? p.c[i] + p.R : max(p.a[i] + p.ra, p.b[i] + p.rb); lo[i] = min(lo[i], a); hi[i] = max(hi[i], b);
    }
    if (box) for (let i = 0; i < 3; i++) { lo[i] = max(lo[i], box[0][i]); hi[i] = min(hi[i], box[1][i]); }
    lo = lo.map((v) => v - cell * 2.37); hi = hi.map((v) => v + cell * 2.37);
    const B = 6, nb = [0, 1, 2].map((i) => ceil((hi[i] - lo[i]) / cell / B)), n = nb.map((v) => v * B + 1);
    const F = new Float32Array(n[0] * n[1] * n[2]).fill(1), id = (x, y, z) => x + n[0] * (y + n[1] * z), lists = new Array(nb[0] * nb[1] * nb[2]);
    const rad = B * cell * 0.87 + cell;
    for (let bz = 0; bz < nb[2]; bz++) for (let by = 0; by < nb[1]; by++) for (let bx = 0; bx < nb[0]; bx++) {
      const cx = lo[0] + (bx + 0.5) * B * cell, cy = lo[1] + (by + 0.5) * B * cell, cz = lo[2] + (bz + 0.5) * B * cell;
      const L = this.prims.filter((p) => sqrt((cx - p.c[0]) ** 2 + (cy - p.c[1]) ** 2 + (cz - p.c[2]) ** 2) < p.R + rad + p.k * 1.5);
      lists[bx + nb[0] * (by + nb[1] * bz)] = L;
      const ok = L.length && this.field(L, cx, cy, cz) < rad * 1.4;
      for (let z = 0; z <= B; z++) for (let y = 0; y <= B; y++) for (let x = 0; x <= B; x++) {
        const gx = bx * B + x, gy = by * B + y, gz = bz * B + z; if ((x === B && bx < nb[0] - 1) || (y === B && by < nb[1] - 1) || (z === B && bz < nb[2] - 1)) continue;
        if (ok) F[id(gx, gy, gz)] = this.field(L, lo[0] + gx * cell, lo[1] + gy * cell, lo[2] + gz * cell);
      }
    }
    const pos = [], vid = new Int32Array(F.length).fill(-1), idx = [], lst = [];
    const inHole = (x, y, z) => hole && x > hole[0][0] + cell && x < hole[1][0] - cell && y > hole[0][1] + cell && y < hole[1][1] - cell && z > hole[0][2] + cell && z < hole[1][2] - cell;
    const outBox = (x, y, z) => box && (x < box[0][0] || x > box[1][0] || y < box[0][1] || y > box[1][1] || z < box[0][2] || z > box[1][2]);
    const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], f = new Float32Array(8);
    for (let z = 0; z < n[2] - 1; z++) for (let y = 0; y < n[1] - 1; y++) for (let x = 0; x < n[0] - 1; x++) {
      let m = 0; const b = id(x, y, z);
      f[0] = F[b]; f[1] = F[b + 1]; f[2] = F[b + n[0]]; f[3] = F[b + n[0] + 1]; const c = b + n[0] * n[1]; f[4] = F[c]; f[5] = F[c + 1]; f[6] = F[c + n[0]]; f[7] = F[c + n[0] + 1];
      for (let i = 0; i < 8; i++) if (f[i] < 0) m |= 1 << i; if (m === 0 || m === 255) continue;
      let sx = 0, sy = 0, sz = 0, k = 0;
      for (const [i, j] of E) if ((f[i] < 0) !== (f[j] < 0)) { const t = f[i] / (f[i] - f[j]); sx += lerp(i & 1, j & 1, t); sy += lerp((i >> 1) & 1, (j >> 1) & 1, t); sz += lerp(i >> 2, j >> 2, t); k++; }
      const X = lo[0] + (x + sx / k) * cell, Y = lo[1] + (y + sy / k) * cell, Z = lo[2] + (z + sz / k) * cell;
      if (inHole(X, Y, Z) || outBox(X, Y, Z)) continue;
      vid[b] = pos.length / 3; pos.push(X, Y, Z); lst.push(lists[floor(x / B) + nb[0] * (floor(y / B) + nb[1] * floor(z / B))]);
    }
    const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
    const nx = 1, ny = n[0], nz = n[0] * n[1];
    for (let z = 1; z < n[2] - 1; z++) for (let y = 1; y < n[1] - 1; y++) for (let x = 1; x < n[0] - 1; x++) {
      const b = id(x, y, z), s = F[b] < 0;
      if (s !== F[b + nx] < 0) quad(vid[b - ny - nz], vid[b - nz], vid[b], vid[b - ny], !s);
      if (s !== F[b + ny] < 0) quad(vid[b - nx - nz], vid[b - nx], vid[b], vid[b - nz], !s);
      if (s !== F[b + nz] < 0) quad(vid[b - nx - ny], vid[b - ny], vid[b], vid[b - nx], !s);
    }
    const nv = pos.length / 3, g = { p: pos, i: idx, n: new Array(nv * 3), col: new Array(nv * 3), fx: new Array(nv * 4), si: new Array(nv * 4), sw: new Array(nv * 4) }, h = cell * 0.35;
    for (let i = 0; i < nv; i++) {
      const L = lst[i]; let x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], gx, gy, gz;
      for (let it = 0; it < 3; it++) {
        gx = this.fine(L, x + h, y, z) - this.fine(L, x - h, y, z); gy = this.fine(L, x, y + h, z) - this.fine(L, x, y - h, z); gz = this.fine(L, x, y, z + h) - this.fine(L, x, y, z - h);
        const l = 1 / (sqrt(gx * gx + gy * gy + gz * gz) || 1); gx *= l; gy *= l; gz *= l;
        if (it < 2) { const d = clamp(this.fine(L, x, y, z), -cell * 0.6, cell * 0.6); x -= gx * d; y -= gy * d; z -= gz * d; }
      }
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; g.n[i * 3] = gx; g.n[i * 3 + 1] = gy; g.n[i * 3 + 2] = gz;
      const bw = new Map(); let dm = 1e9; const ds = L.map((p) => { const d = this.d1(p, x, y, z); if (!p.cut && p.bone >= 0) dm = min(dm, d); return d; });
      let cr = 0, cg = 0, cb = 0, cs = 0; const fx = [0, 0, 0, 0];
      L.forEach((p, j) => {
        const e = (ds[j] - dm) / p.soft; if (!p.cut && p.bone >= 0) { const w = exp(-e * 1.6) * p.w; if (w > (bw.get(p.bone) || 0)) bw.set(p.bone, w); }
        if (p.paint) { const w = p.cut ? 4 * exp(-max(0, ds[j]) / (p.soft * 0.15)) : exp(-e * 3); cr += p.col[0] * w; cg += p.col[1] * w; cb += p.col[2] * w; for (let q = 0; q < 4; q++) fx[q] += p.fx[q] * w; cs += w; }
      });
      let ao = 1; for (const [r, w] of [[0.35, 0.45], [1, 0.6]]) { const q = r * this.o.ao; ao -= w * clamp((q - this.field(this.prims.length > 90 ? L : L, x + gx * q, y + gy * q, z + gz * q)) / q); } ao = clamp(ao, 0.22, 1);
      const va = (1 + 0.28 * noise3(x * 9 + 3, y * 9, z * 9) + 0.14 * noise3(x * 31, y * 31, z * 31)) * ao / (cs || 1);
      g.col[i * 3] = cr * va; g.col[i * 3 + 1] = cg * va; g.col[i * 3 + 2] = cb * va; for (let q = 0; q < 4; q++) g.fx[i * 4 + q] = fx[q] / (cs || 1);
      const top = [...bw].sort((a, b) => b[1] - a[1]).slice(0, 4), s = top.reduce((a, b) => a + b[1], 0) || 1;
      for (let q = 0; q < 4; q++) { g.si[i * 4 + q] = top[q] ? top[q][0] : 0; g.sw[i * 4 + q] = top[q] ? top[q][1] / s : 0; }
    }
    return g;
  }
}

/* --------------------------------------------------------------- explicit parts ----------------------------------------------------------- */
function crom(P, t) {
  const n = P.length - 1, f = clamp(t) * n, i = min(floor(f), n - 1), u = f - i, a = P[max(i - 1, 0)], b = P[i], c = P[i + 1], d = P[min(i + 2, n)];
  const q = (a, b, c, d) => 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u);
  return Array.isArray(b) ? b.map((_, j) => q(a[j], b[j], c[j], d[j])) : q(a, b, c, d);
}
function calcN(g) {
  const n = new Array(g.p.length).fill(0), p = g.p;
  for (let k = 0; k < g.i.length; k += 3) {
    const a = g.i[k] * 3, b = g.i[k + 1] * 3, c = g.i[k + 2] * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; for (const q of [a, b, c]) { n[q] += x; n[q + 1] += y; n[q + 2] += z; }
  }
  for (let k = 0; k < n.length; k += 3) { const l = 1 / (Math.hypot(n[k], n[k + 1], n[k + 2]) || 1); n[k] *= l; n[k + 1] *= l; n[k + 2] *= l; } g.n = n; return g;
}
/** tapered tube along a spline; radii numbers or [side, up] pairs; tv = 0..1 along (for colour ramps) */
function sweep(pts, rad, { rings = 8, seg = 8, up = [0, 0, 1], ridge = 0, ridges = 0, flat = false, sharp = 0 } = {}) {
  const g = { p: [], i: [], tv: [] }, U = v3(up), T = new THREE.Vector3(), S = new THREE.Vector3(), B = new THREE.Vector3();
  for (let r = 0; r <= rings; r++) {
    const t = r / rings, c = crom(pts, t), e = 0.01, a = crom(pts, max(0, t - e)), b = crom(pts, min(1, t + e)); T.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); S.crossVectors(U, T).normalize(); B.crossVectors(T, S);
    let q = crom(rad, t); if (!Array.isArray(q)) q = [q, q]; const rr = 1 + ridge * abs(sin(t * ridges * PI)) * (1 - t * 0.6);
    for (let s = 0; s < seg; s++) { const an = (s / seg) * PI * 2; let x = cos(an), y = sin(an); if (sharp) { const w = lerp(1, abs(x) + abs(y), -sharp); x *= 1 / (w || 1); y *= 1 / (w || 1); } x *= max(q[0], 1e-4) * rr; y *= max(q[1], 1e-4) * rr; g.p.push(c[0] + S.x * x + B.x * y, c[1] + S.y * x + B.y * y, c[2] + S.z * x + B.z * y); g.tv.push(t); }
  }
  for (let r = 0; r < rings; r++) for (let s = 0; s < seg; s++) { const a = r * seg + s, b = r * seg + ((s + 1) % seg), c = a + seg, d = b + seg; g.i.push(a, b, d, a, d, c); }
  for (const [r, f] of [[0, 1], [rings, 0]]) { const c = crom(pts, r / rings), o = g.p.length / 3; g.p.push(...c); g.tv.push(r / rings); for (let s = 0; s < seg; s++) { const a = r * seg + s, b = r * seg + ((s + 1) % seg); if (f) g.i.push(o, b, a); else g.i.push(o, a, b); } }
  return flat ? facet(g) : calcN(g);
}
function facet(g) { const p = [], i = [], tv = []; g.i.forEach((k, j) => { p.push(g.p[k * 3], g.p[k * 3 + 1], g.p[k * 3 + 2]); tv.push(g.tv ? g.tv[k] : 0); i.push(j); }); return calcN({ p, i, tv }); }
/** armour plate: outer surface fn(u,v), rolled lip, turned-in rim. closed = wraps in u */
function plate(fn, nu, nv, { th = 0.012, lip = 0.006, closed = false } = {}) {
  const us = [], vs = [], e = 0.035; if (closed) for (let i = 0; i < nu; i++) us.push(i / nu); else { us.push(0, e); for (let i = 1; i < nu; i++) us.push(i / nu); us.push(1 - e, 1); } if (nv < 4) for (let i = 0; i <= nv; i++) vs.push(i / nv); else { vs.push(0, e); for (let i = 1; i < nv; i++) vs.push(i / nv); vs.push(1 - e, 1); }
  const g = { p: [], i: [], wear: [] }, U = us.length, W = vs.length, h = 1e-3;
  const nrm = (u, v) => { const a = v3(fn(u + h, v)).sub(v3(fn(u - h, v))), b = v3(fn(u, v + h)).sub(v3(fn(u, v - h))); return a.cross(b).normalize(); };
  const edge = (u, v) => max(closed ? 0 : 1 - min(u, 1 - u) / 0.09, 1 - min(v, 1 - v) / 0.09, 0);
  for (const v of vs) for (const u of us) { const p = fn(u, v), n = nrm(clamp(u, closed ? -9 : h, closed ? 9 : 1 - h), clamp(v, h, 1 - h)), k = edge(u, v), l = lip * smoothstep(0, 0.6, k) - lip * 0.7 * smoothstep(0.75, 1, k); g.p.push(p[0] + n.x * l, p[1] + n.y * l, p[2] + n.z * l); g.wear.push(k); }
  const S = closed ? U : U - 1; for (let j = 0; j < W - 1; j++) for (let i = 0; i < S; i++) { const a = j * U + i, b = j * U + ((i + 1) % U), c = a + U, d = b + U; g.i.push(a, b, d, a, d, c); }
  const rim = (ids, wrap) => { const o = g.p.length / 3; ids.forEach((q) => { const u = us[q % U], v = vs[floor(q / U)], p = fn(u, v), n = nrm(clamp(u, closed ? -9 : h, closed ? 9 : 1 - h), clamp(v, h, 1 - h)); g.p.push(p[0] - n.x * th, p[1] - n.y * th, p[2] - n.z * th); g.wear.push(0.3); }); for (let i = 0; i < ids.length - (wrap ? 0 : 1); i++) { const j = (i + 1) % ids.length; g.i.push(ids[j], ids[i], o + i, ids[j], o + i, o + j); } };
  const row = (j) => us.map((_, i) => j * U + i), colm = (i) => vs.map((_, j) => j * U + i);
  if (closed) { rim(row(0), true); rim(row(W - 1).reverse(), true); } else rim([...row(0), ...colm(U - 1).slice(1), ...row(W - 1).reverse().slice(1), ...colm(0).reverse().slice(1, -1)], true);
  return calcN(g);
}
/** plate wrapped round a vertical axis. angle 0 = +Z, + toward +X. prof = [[y, r], ...] */
function band({ c = [0, 0, 0], prof, a0 = -PI, a1 = PI, sx = 1, sz = 1, nu = 12, nv = 4, keel = 0, closed, edge = 0, th, lip }) {
  closed = closed ?? a1 - a0 > 6.2;
  return plate((u, v) => { const a = lerp(a0, a1, u); let [y, r] = crom(prof, v); if (keel) r *= 1 + keel * Math.pow(max(0, cos(a)), 14); if (edge) y += edge * (closed ? cos(a * 2) : 1 - (2 * u - 1) ** 2) * (1 - v); return [c[0] + sin(a) * r * sx, c[1] + y, c[2] + cos(a) * r * sz]; }, nu, nv, { closed, th, lip });
}
function blob(c, r, seg = 8, rot) { const s = new THREE.SphereGeometry(1, seg, max(4, seg * 0.7 | 0)); s.scale(...r); if (rot) s.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot, 'YXZ'))); s.translate(...c); return { p: [...s.attributes.position.array], n: [...s.attributes.normal.array], i: [...s.index.array] }; }

/* -------------------------------------------------------------- builder ------------------------------------------------------------------- */
class Builder {
  constructor(rig) { this.rig = rig; this.cls = {}; this.fl = { p: [], f: [], si: [], sw: [], i: [] }; }
  buf(c) { return (this.cls[c] ||= { p: [], n: [], col: [], fx: [], si: [], sw: [], uv: [], i: [] }); }
  body(c, g) { const b = this.buf(c), o = b.p.length / 3; for (const k of ['p', 'n', 'col', 'fx', 'si', 'sw']) for (const v of g[k]) b[k].push(v); for (let i = 0; i < g.p.length / 3; i++) b.uv.push(0, 0); for (const v of g.i) b.i.push(v + o); }
  /** bone: name | [[name,w],..] | (x,y,z)=>[[name,w],..]. local = authored in the bone's neutral frame. */
  add(c, g, bone, { col = [0.1, 0.1, 0.1], col2, fx = [0, 0, 0.6, 0], fx2, wear = 0, local = false, at, rot, mir = false, vary = 0.25, shade } = {}) {
    const P = new THREE.Vector3(), N = new THREE.Vector3(), M = new THREE.Matrix4(), n1 = typeof bone === 'string' ? bone : Array.isArray(bone) ? bone[0][0] : null;
    if (at || rot) M.makeRotationFromEuler(new THREE.Euler(...(rot || [0, 0, 0]), 'YXZ')).setPosition(...(at || [0, 0, 0]));
    if (local) { const b = this.rig.bones[this.rig.id[n1]]; M.premultiply(new THREE.Matrix4().makeRotationFromQuaternion(b.R.clone().invert()).setPosition(...b.h)); }
    for (const s of mir ? [1, -1] : [1]) {
      const b = this.buf(c), o = b.p.length / 3, nm = (q) => this.rig.id[s < 0 ? swapLR(q) : q];
      for (let i = 0; i < g.p.length / 3; i++) {
        P.set(g.p[i * 3], g.p[i * 3 + 1], g.p[i * 3 + 2]).applyMatrix4(M); N.set(g.n[i * 3], g.n[i * 3 + 1], g.n[i * 3 + 2]).transformDirection(M);
        const w = typeof bone === 'function' ? bone(P.x, P.y, P.z, i) : typeof bone === 'string' ? [[bone, 1]] : bone; let ws = 0; for (const q of w) ws += q[1];
        for (let q = 0; q < 4; q++) { b.si.push(w[q] ? nm(w[q][0]) : 0); b.sw.push(w[q] ? w[q][1] / ws : 0); }
        b.p.push(P.x * s, P.y, P.z); b.n.push(N.x * s, N.y, N.z);
        const tv = g.tv ? g.tv[i] : 0, k = (g.wear ? g.wear[i] : 0) * wear, va = (1 + vary * noise3(P.x * 11, P.y * 11, P.z * 11) + vary * 0.5 * noise3(P.x * 37, P.y * 37, P.z * 37)) * (shade ? shade(P.x, P.y, P.z, i) : 1);
        for (let q = 0; q < 3; q++) b.col.push((col2 ? lerp(col[q], col2[q], tv) : col[q]) * va * (1 + k * 2.2)); for (let q = 0; q < 4; q++) b.fx.push((fx2 ? lerp(fx[q], fx2[q], tv) : fx[q]) * (q === 2 ? 1 - k * 0.35 : 1));
        b.uv.push(g.uv ? g.uv[i * 2] : 0, g.uv ? g.uv[i * 2 + 1] : 0);
      }
      for (let i = 0; i < g.i.length; i += 3) if (s > 0) b.i.push(g.i[i] + o, g.i[i + 1] + o, g.i[i + 2] + o); else b.i.push(g.i[i] + o, g.i[i + 2] + o, g.i[i + 1] + o);
    }
    return this;
  }
  /** camera-facing flame tongue rooted at a bind-space point */
  flame(bone, p, size, { local = false, seed, n = 4 } = {}) {
    const f = this.fl, b = this.rig.bones[this.rig.id[bone]], P = v3(p); if (local) P.applyQuaternion(b.R.clone().invert()).add(v3(b.h)); const o = f.p.length / 3; seed = seed ?? (o * 0.6180339) % 1;
    for (let j = 0; j <= n; j++) for (const s of [-1, 1]) { f.p.push(P.x, P.y, P.z); f.f.push(s, j / n, seed, size); f.si.push(this.rig.id[bone], 0, 0, 0); f.sw.push(1, 0, 0, 0); }
    for (let j = 0; j < n; j++) { const a = o + j * 2; f.i.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  }
  finish() {
    const out = {}, S = this.rig.scale; let tris = 0;
    const mk = (b, list) => { const g = new THREE.BufferGeometry(), sc = new Float32Array(b.p); for (let i = 0; i < sc.length; i++) sc[i] *= S; g.setAttribute('position', new THREE.BufferAttribute(sc, 3)); for (const [n, k, z] of list) g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(b[k]), z)); g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(b.si), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array(b.sw), 4)); g.setIndex(b.i); tris += b.i.length / 3; g.computeBoundingSphere(); g.computeBoundingBox(); return g; };
    for (const c in this.cls) out[c] = mk(this.cls[c], [['normal', 'n', 3], ['color', 'col', 3], ['aFx', 'fx', 4], ['uv', 'uv', 2]]);
    if (this.fl.p.length) { for (let i = 3; i < this.fl.f.length; i += 4) this.fl.f[i] *= S; out.fire = mk(this.fl, [['aF', 'f', 4]]); }
    return { geos: out, tris };
  }
}

/* -------------------------------------------------------------- textures ------------------------------------------------------------------ */
let TEX = null;
function ownTextures() {
  if (TEX) return TEX;
  const r = rng(77), N = 512, G = 9, pts = []; for (let i = 0; i < G * G; i++) pts.push([r(), r()]);
  const wrapNoise = (n, seed) => { const g = new Float32Array(n * n), q = rng(seed); for (let i = 0; i < g.length; i++) g[i] = q(); return (x, y) => { x = ((x % n) + n) % n; y = ((y % n) + n) % n; const xi = floor(x), yi = floor(y), u = x - xi, v = y - yi, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v), a = (i, j) => g[(i % n) + (j % n) * n]; return lerp(lerp(a(xi, yi), a(xi + 1, yi), s), lerp(a(xi, yi + 1), a(xi + 1, yi + 1), s), t); }; };
  const n8 = wrapNoise(8, 1), n16 = wrapNoise(16, 2), n32 = wrapNoise(32, 3), n64 = wrapNoise(64, 4), n128 = wrapNoise(128, 5);
  const crack = new Float32Array(N * N), H = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, wx = u * G + (n16(u * 16, v * 16) - 0.5) * 1.1 + (n64(u * 64, v * 64) - 0.5) * 0.28, wy = v * G + (n16(v * 16 + 5, u * 16) - 0.5) * 1.1 + (n64(v * 64 + 9, u * 64) - 0.5) * 0.28, xi = floor(wx), yi = floor(wy);
    let d1 = 9, d2 = 9; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const p = pts[((xi + i + G * 2) % G) + ((yi + j + G * 2) % G) * G], d = Math.hypot(xi + i + p[0] - wx, yi + j + p[1] - wy); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
    const e = d2 - d1, wd = 0.35 + 0.9 * n8(u * 8, v * 8), i = y * N + x; crack[i] = clamp(1 - e / (0.24 * wd)); H[i] = smoothstep(0, 0.22, e) * 0.75 + 0.3 * n32(u * 32, v * 32) + 0.25 * n64(u * 64, v * 64) + 0.12 * n128(u * 128, v * 128);
  }
  const A = new Uint8Array(N * N * 4), B = new Uint8Array(N * N * 4), at = (x, y) => H[((x + N) % N) + ((y + N) % N) * N];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x, nx = (at(x - 1, y) - at(x + 1, y)) * 2.2, ny = (at(x, y - 1) - at(x, y + 1)) * 2.2; A[i * 4] = crack[i] * 255; A[i * 4 + 1] = clamp(H[i] / 1.4) * 255; A[i * 4 + 2] = clamp(nx * 0.5 + 0.5) * 255; A[i * 4 + 3] = clamp(ny * 0.5 + 0.5) * 255; const g = 150 + 70 * n64(x / 8, y / 8) + 35 * n128(x / 4, y / 4); B[i * 4] = B[i * 4 + 1] = B[i * 4 + 2] = g; B[i * 4 + 3] = 255; }
  const M = 128, C = new Uint8Array(M * M * 4); for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) { const u = x / M, v = y / M, i = (y * M + x) * 4; C[i] = 255 * (0.5 * n8(u * 8, v * 8) + 0.3 * n16(u * 16, v * 16) + 0.2 * n32(u * 32, v * 32)); C[i + 1] = 255 * (0.5 * n8(u * 8 + 3, v * 8 + 5) + 0.3 * n16(u * 16 + 3, v * 16 + 1) + 0.2 * n32(u * 32 + 7, v * 32)); C[i + 3] = 255; }
  const mk = (d, n) => { const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; };
  const nm = new Uint8Array(N * N * 4); for (let i = 0; i < N * N; i++) { nm[i * 4] = A[i * 4 + 2]; nm[i * 4 + 1] = A[i * 4 + 3]; nm[i * 4 + 2] = 230; nm[i * 4 + 3] = 255; }
  return (TEX = { crack: mk(A, N), grey: mk(B, N), noise: mk(C, M), nrm: mk(nm, N) });
}
function texSet(G, name) { const o = ownTextures(); try { const s = G && G.tex && G.tex.get && G.tex.get(name); if (s && s.map) return { map: s.map, nrm: s.normalMap || o.nrm }; } catch (e) { /* fallback below */ } return { map: o.grey, nrm: o.nrm }; }

/* -------------------------------------------------------------- materials ----------------------------------------------------------------- */
const VP = `
attribute vec4 aFx; varying vec4 vFx; varying vec3 vB; varying vec3 vBN; varying vec3 vR0; varying vec3 vR1; varying vec3 vR2; varying vec2 vU;
uniform float uT; uniform float uWind;
`;
const FP = `
varying vec4 vFx; varying vec3 vB; varying vec3 vBN; varying vec3 vR0; varying vec3 vR1; varying vec3 vR2; varying vec2 vU;
uniform sampler2D uMap; uniform sampler2D uNrm; uniform sampler2D uCrk; uniform float uT,uFlash,uDis,uHeat,uScl,uCs; uniform vec3 uHot,uHot2;
vec3 eBW; vec4 eCr;
#ifdef EWING
#define EGL vec3(.55,.3,.25)
#else
#define EGL vec3(1.)
#endif
vec4 etri(sampler2D t, vec3 p){ return texture2D(t,p.zy)*eBW.x+texture2D(t,p.xz)*eBW.y+texture2D(t,p.xy)*eBW.z; }
vec3 enrm(sampler2D t, vec3 p, int m){ vec4 a=texture2D(t,p.zy),b=texture2D(t,p.xz),c=texture2D(t,p.xy); vec2 x=(m==0?a.xy:a.zw)*2.-1.,y=(m==0?b.xy:b.zw)*2.-1.,z=(m==0?c.xy:c.zw)*2.-1.;
 return vec3(0.,x.y,x.x)*eBW.x+vec3(y.x,0.,y.y)*eBW.y+vec3(z.x,z.y,0.)*eBW.z; }
float eh(vec3 p){ return fract(sin(dot(p,vec3(12.99,78.23,37.72)))*43758.55); }
float en(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(eh(i),eh(i+vec3(1,0,0)),f.x),mix(eh(i+vec3(0,1,0)),eh(i+vec3(1,1,0)),f.x),f.y),mix(mix(eh(i+vec3(0,0,1)),eh(i+vec3(1,0,1)),f.x),mix(eh(i+vec3(0,1,1)),eh(i+vec3(1,1,1)),f.x),f.y),f.z); }
`;
const HOT = [new THREE.Color(1.0, 0.27, 0.045), new THREE.Color(1.0, 0.6, 0.2)]; // glow of cracks and flames: deep, bright
function solidMaterial(set, u, { wing = false, two = false, scl, cs, hot }) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, side: wing || two ? THREE.DoubleSide : THREE.FrontSide, envMapIntensity: 1 });
  if (wing) m.defines = { ...m.defines, EWING: 1 };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, { uMap: { value: set.map }, uNrm: { value: set.nrm }, uCrk: { value: TEX.crack }, uScl: { value: scl }, uCs: { value: cs }, uHot: { value: hot[0] }, uHot2: { value: hot[1] } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + VP).replace('#include <skinnormal_vertex>', `#include <skinnormal_vertex>
      vFx=aFx; vB=position; vBN=normal; vU=uv;
      #ifdef USE_SKINNING
      mat3 eM=normalMatrix*mat3(skinMatrix);
      #else
      mat3 eM=normalMatrix;
      #endif
      vR0=eM[0]; vR1=eM[1]; vR2=eM[2];`).replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef EWING
      transformed += normal*sin(uT*7.+position.x*3.+position.y*4.)*uWind*uv.y;
      #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>' + FP)
      .replace('#include <map_fragment>', `
      vec3 eN=normalize(vBN); eBW=abs(eN); eBW*=eBW; eBW*=eBW; eBW/=(eBW.x+eBW.y+eBW.z);
      float eEdge=0.;
      if(uDis>0.){ float q=en(vB*uCs*5.)*.6+en(vB*uCs*13.)*.4; q=q*.62+.19; float th=uDis*1.02; if(q<th) discard; eEdge=(1.-smoothstep(0.,.07,q-th))*step(.001,uDis); }
      vec3 eMean=textureLod(uMap,vec2(.5),12.).rgb;
      #ifdef EWING
      eCr=texture2D(uCrk,vU); vec3 eD=texture2D(uMap,vU*2.).rgb/max(eMean,vec3(.03)); float eV=smoothstep(.35,1.,eCr.r)*step(.001,vFx.x); diffuseColor.rgb*=mix(1.,.45,eV);
      #else
      eCr=etri(uCrk,vB*uCs); vec3 eD=etri(uMap,vB*uScl).rgb/max(eMean,vec3(.03));
      #endif
      eD=clamp(eD,0.,2.5); diffuseColor.rgb*=mix(vec3(1.),eD,.7); float eHgt=eCr.g;
      float eMask=smoothstep(.02,.35,vFx.x); diffuseColor.rgb*=mix(1.,mix(1.12,.3,smoothstep(.0,.6,eCr.r)),eMask);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(vFx.z*(.75+.5*dot(eD,vec3(.33)))+(.5-eHgt)*.25,.12,1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vFx.w;')
      .replace('#include <normal_fragment_maps>', `
      #ifdef EWING
      vec3 eNp=normalize(eN+vec3((eCr.zw*2.-1.)*.9*step(.001,vFx.x)+(texture2D(uNrm,vU*2.).xy*2.-1.)*.4,0.));
      #else
      vec3 eNp=normalize(eN+enrm(uNrm,vB*uScl,0)*.75+enrm(uCrk,vB*uCs,1)*(.25+.9*eMask));
      #endif
      normal=normalize(mat3(vR0,vR1,vR2)*eNp)*faceDirection;`)
      .replace('#include <emissivemap_fragment>', `
      { float fl=.62+.38*sin(uT*1.9+vB.y*4./uCs+eHgt*7.); float hot=smoothstep(.4,1.,eCr.r); float ng=1.;
      #ifndef EWING
      ng=smoothstep(.34,.62,en(vB*uCs*1.7+vec3(0.,-uT*.12,0.)));
      #endif
      float g=vFx.x*(.55+.55*uHeat)*fl; vec3 hc=mix(uHot*vec3(.8,.35,.2),mix(uHot,uHot2,hot*hot*.5),hot);
      totalEmissiveRadiance+=hc*g*(hot*mix(.35,1.,ng)*3.2+eCr.r*uHot2*.16*ng)*EGL;
      totalEmissiveRadiance+=mix(uHot,uHot2,vFx.y*.4)*vFx.y*(1.15+1.1*uHeat);
      float fr=pow(clamp(1.-abs(dot(normal,normalize(vViewPosition))),0.,1.),3.);
      totalEmissiveRadiance+=uHot*fr*(.05+.12*vFx.x+.10*uHeat);
      #ifdef EWING
      totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.35,.15)*(1.-eV)*(.2+.4*uHeat)*vU.x*step(.001,vFx.x);
      #endif
      totalEmissiveRadiance+=vec3(1.,.78,.6)*uFlash*(.17+1.*fr);
      totalEmissiveRadiance+=mix(uHot,uHot2,.4)*eEdge*3.5; }`);
  };
  m.customProgramCacheKey = () => 'ember-solid' + (wing ? 'w' : '');
  return m;
}
const FV = `
attribute vec4 aF; uniform float uT,uFlame; uniform vec3 uVel; varying vec3 vP; varying float vFogD;
#include <common>
#include <skinning_pars_vertex>
void main(){ vec3 transformed=position;
 #include <skinbase_vertex>
 #include <skinning_vertex>
 vec3 w=(modelMatrix*vec4(transformed,1.)).xyz; float s=aF.z, t=uT*(1.+fract(s*7.3)*.7)+s*31.; float v=aF.y;
 float h=aF.w*uFlame*(.72+.28*sin(t*4.7)+.16*sin(t*11.3));
 vec3 ax=normalize(vec3(sin(t*2.1)*.12,1.,cos(t*1.7)*.12)+uVel*v); vec3 vd=normalize(cameraPosition-w); vec3 sd=normalize(cross(ax,vd));
 w+=ax*(v-.16)*h+sd*(aF.x*aF.w*uFlame*.25+sin(t*6.-v*5.)*v*v*h*.12)+vd*.02*aF.w;
 vP=vec3(aF.x*.5+.5,v,s); vec4 mv=viewMatrix*vec4(w,1.); vFogD=-mv.z; gl_Position=projectionMatrix*mv; }`;
const FF = `
uniform sampler2D uNoise; uniform float uT,uFlame,uHeat,uOwn; uniform vec3 uHot,uHot2; varying vec3 vP; varying float vFogD; uniform float fogDensity;
#include <common>
void main(){ float x=vP.x*2.-1., v=vP.y; vec2 q=vec2(vP.x*.55+vP.z*5.,v*.7-uT*(.9+vP.z*.5)); float n=texture2D(uNoise,q).r, n2=texture2D(uNoise,q*2.1+vec2(.3,-uT*.6)).g;
 x+=(n-.5)*1.1*v; float prof=sqrt(clamp(v*7.,0.,1.))*pow(max(1.-v,0.),.75)*.95; float d=1.-abs(x)/max(prof,.02); float a=d*1.25-(1.-n2)*(.35+1.5*v)+.25; a=smoothstep(0.,.85,a);
 vec3 c=mix(vec3(.75,.06,.005),vec3(1.,.30,.03),smoothstep(.05,.45,a)); c=mix(c,vec3(1.,.6,.17),smoothstep(.6,1.,a)*(1.-v*.8)); c=mix(c,mix(uHot*.8,uHot2,smoothstep(.3,1.,a)),uOwn);
 float k=a*(1.-smoothstep(.75,1.,v))*(1.25+.4*uHeat);
 #ifdef USE_FOG
 k*=exp(-fogDensity*fogDensity*vFogD*vFogD);
 #endif
 gl_FragColor=vec4(c*k,min(1.,a*.8)*(1.-smoothstep(.75,1.,v)));
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
function fireMaterial(u, hot) {
  const m = new THREE.ShaderMaterial({ vertexShader: FV, fragmentShader: FF, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, premultipliedAlpha: true, side: THREE.DoubleSide, fog: true, uniforms: { fogColor: { value: new THREE.Color() }, fogNear: { value: 1 }, fogFar: { value: 2000 }, fogDensity: { value: 0 }, uNoise: { value: TEX.noise }, uHot: { value: hot[0] }, uHot2: { value: hot[1] }, uOwn: { value: hot === HOT ? 0 : 1 } } });
  for (const k in u) m.uniforms[k] = u[k]; return m;
}

/* -------------------------------------------------------------- clips --------------------------------------------------------------------- */
/** pose object -> flat array; keys ending in "2" set both sides (value given for the left side, mirrored for the right) */
function compile(rig, pose, base, mask) {
  const a = Float32Array.from(base);
  const put = (k, v) => { const c = rig.chan[k]; if (c === undefined) return; a[c] = v[0]; a[c + 1] = v[1] || 0; a[c + 2] = v[2] || 0; if (mask) mask[c] = mask[c + 1] = mask[c + 2] = 1; };
  for (const k in pose) if (k.endsWith('2')) { const n = k.slice(0, -1), v = pose[k]; put(n + 'L', v); put(n + 'R', /^(arm|foot|dir|el)/.test(n) ? [-v[0], v[1], v[2]] : [v[0], -(v[1] || 0), -(v[2] || 0)]); }
  for (const k in pose) if (!k.endsWith('2')) put(k, pose[k]);
  return a;
}
function compileClips(rig, basePose, clips) {
  const base = compile(rig, basePose, new Float32Array(rig.nc)), out = {};
  for (const n in clips) { const mask = new Float32Array(rig.nc), src = clips[n]; src.forEach((k) => compile(rig, k[1], base, mask)); out[n] = { mask, hold: n === 'die', free: src.free || 0, keys: src.map((k) => ({ t: k[0], e: k[2] || 'io', a: compile(rig, k[1], base) })) }; }
  return { base, clips: out };
}
const EASE = { io: (t) => t * t * (3 - 2 * t), in: (t) => t * t * t, out: (t) => 1 - (1 - t) ** 3, lin: (t) => t };

/* -------------------------------------------------------------- runtime ------------------------------------------------------------------- */
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _T = new THREE.Vector3(), _u = new THREE.Vector3(), _w = new THREE.Vector3(), _n = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _v = new THREE.Vector3();
const DEFS = {};
function getDef(type) { return (DEFS[type] ||= BUILD[type]()); }

function makeModel(G, type) {
  ownTextures(); const D = getDef(type), rig = D.rig, S = rig.scale, nb = rig.bones.length;
  const object = new THREE.Group(); object.name = type;
  const bones = rig.bones.map((b) => { const o = new THREE.Bone(); o.name = b.name; o.position.copy(b.off); return o; });
  rig.bones.forEach((b, i) => (b.parent < 0 ? object : bones[b.parent]).add(bones[i]));
  const skel = new THREE.Skeleton(bones, D.inverses ||= rig.bones.map((b) => new THREE.Matrix4().makeTranslation(-b.pos.x, -b.pos.y, -b.pos.z)));
  const U = { uT: { value: Math.random() * 50 }, uFlash: { value: 0 }, uDis: { value: 0 }, uHeat: { value: 0 }, uFlame: { value: 1 }, uVel: { value: new THREE.Vector3() }, uWind: { value: D.wind || 0 } };
  const meshes = [], mats = [], I = new THREE.Matrix4();
  for (const c in D.geos) {
    const m = c === 'fire' ? fireMaterial(U, D.hot || HOT) : solidMaterial(texSet(G, D.maps[c]), U, { wing: c === 'wing', two: c === 'metal', scl: D.scl[c] ?? D.scl.flesh, cs: D.cs, hot: D.hot || HOT });
    const mesh = new THREE.SkinnedMesh(D.geos[c], m); mesh.bind(skel, I); mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, D.height * 0.5, 0), D.bound); mesh.boundingBox = new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(0, D.height * 0.5, 0), new THREE.Vector3(1, 1, 1).multiplyScalar(D.bound * 2));
    mesh.castShadow = c !== 'fire'; mesh.receiveShadow = c !== 'fire'; if (c === 'fire') mesh.renderOrder = 5; object.add(mesh); meshes.push(mesh); mats.push(m);
  }
  const muzzle = new THREE.Object3D(); { const [bn, p] = D.muzzle, b = rig.bones[rig.id[bn]]; muzzle.position.copy(v3(p).multiplyScalar(S).applyQuaternion(b.R.clone().invert())); bones[rig.id[bn]].add(muzzle); }
  const nc = rig.nc, cur = Float32Array.from(D.base), pose = Float32Array.from(D.base), snap = Float32Array.from(D.base), cp = new Float32Array(nc);
  const Wq = [], Wp = []; for (let i = 0; i < nb; i++) { Wq.push(new THREE.Quaternion()); Wp.push(new THREE.Vector3()); } const Aq = rig.bones.map(() => new THREE.Quaternion());
  let act = null, actT = 0, actD = 1, snapT = 1, snapD = 0.12, speedT = 0, airT = 0, first = true, lastYaw = 0, disp = false, back = false;
  const st = { t: Math.random() * 20, ph: Math.random(), speed: 0, turn: 0, dt: 0, air: 0, vy: 0 }; const lastPos = new THREE.Vector3();
  const pset = (n, x, y = 0, z = 0) => { const c = rig.chan[n]; if (c === undefined) return; pose[c] += x; pose[c + 1] += y; pose[c + 2] += z; };
  const pset2 = (n, x, y = 0, z = 0) => { pset(n + 'L', x, y, z); pset(n + 'R', x, -y, -z); };
  const P = { add: pset, add2: pset2, get: (n, i = 0) => pose[rig.chan[n] + i] };
  const chv = (c, out) => out.set(cur[c], cur[c + 1], cur[c + 2]);

  function solve(l) {
    const [i0, i1, i2] = l.ix, p0 = rig.bones[i0].parent, C = rig.chan; Wp[i0].copy(rig.bones[i0].off).applyQuaternion(Aq[p0]).add(Wp[p0]); const parQ = Wq[p0];
    if (l.pivot) { // leg: foot target in object space
      chv(C['toe' + l.id], _v); Wq[i2].setFromEuler(_e.set(_v.x, _v.y + (l.yaw || 0), _v.z)); chv(C['foot' + l.id], _T).multiplyScalar(S).add(l.pivotV).add(_a.copy(l.ank).applyQuaternion(Wq[i2]));
      _w.copy(l.poleV); if (cur[C.curl]) _w.lerp(_b.set(Math.sign(l.pole[0]), -0.8, 0), cur[C.curl]); _w.applyQuaternion(parQ); if (l.yaw) _w.applyAxisAngle(_a.set(0, 1, 0), l.yaw);
    } else { chv(C['arm' + l.id], _T); const d = _T.length(); if (d < 0.42) _T.multiplyScalar(0.42 / (d || 1)); _T.multiplyScalar(l.L1 + l.L2).applyQuaternion(parQ).add(Wp[i0]); chv(C['el' + l.id], _w).add(l.poleV).applyQuaternion(parQ); }
    _u.subVectors(_T, Wp[i0]); let d = _u.length(); _u.multiplyScalar(1 / (d || 1)); d = clamp(d, abs(l.L1 - l.L2) * 1.05 + 1e-3, (l.L1 + l.L2) * 0.9985);
    _w.addScaledVector(_u, -_w.dot(_u)); if (_w.lengthSq() < 1e-6) _w.set(0, 0, 1); _w.normalize(); _n.crossVectors(_u, _w).normalize();
    const x = (d * d + l.L1 * l.L1 - l.L2 * l.L2) / (2 * d), h = sqrt(max(0, l.L1 * l.L1 - x * x));
    _a.copy(_u).multiplyScalar(x).addScaledVector(_w, h); _b.copy(_u).multiplyScalar(d).sub(_a); Wp[i1].copy(Wp[i0]).add(_a); Wp[i2].copy(Wp[i1]).add(_b); _a.normalize(); _b.normalize();
    basisQ(_a, _n, Wq[i0]).multiply(l.q1); basisQ(_b, _n, Wq[i1]).multiply(l.q2);
    if (!l.pivot && l.mode !== 'fk') { // weapon hand: +Z of the hand along dir
      chv(C['dir' + l.id], _z).applyQuaternion(parQ).normalize(); const z = _T.copy(_z), y = _v;
      if (l.mode === 'shield') { y.set(0, 1, 0); z.y *= 0.4; z.normalize(); } else y.copy(_b).negate().addScaledVector(_u.crossVectors(_n, _b), 0.35);
      y.addScaledVector(z, -y.dot(z)).normalize(); _a.crossVectors(y, z); Wq[i2].setFromRotationMatrix(_m.makeBasis(_a, y, z));
    }
  }
  function apply() {
    for (let i = 0; i < nb; i++) {
      const b = rig.bones[i], o = bones[i];
      if (b.ik) solve(b.ik);
      if (b.parent < 0) { Wq[i].setFromEuler(_e.set(cur[b.ch], cur[b.ch + 1], cur[b.ch + 2])); chv(rig.chan.pos, Wp[i]).multiplyScalar(S).add(b.off); o.position.copy(Wp[i]); Aq[i].copy(Wq[i]).multiply(b.R); o.quaternion.copy(Aq[i]); continue; }
      if (b.ch >= 0) { Wq[i].copy(Wq[b.parent]).multiply(_q.setFromEuler(_e.set(cur[b.ch], cur[b.ch + 1], cur[b.ch + 2]))); }
      Wp[i].copy(b.off).applyQuaternion(Aq[b.parent]).add(Wp[b.parent]);
      Aq[i].copy(Wq[i]).multiply(b.R); o.quaternion.copy(_q2.copy(Aq[b.parent]).invert().multiply(Aq[i]));
    }
  }
  function sample(clip, t, out) {
    const K = clip.keys; let i = 0; while (i < K.length && K[i].t <= t) i++; const b = K[min(i, K.length - 1)], aT = i ? K[i - 1].t : 0, A = i ? K[i - 1].a : D.base, k = i >= K.length ? 1 : EASE[b.e](clamp((t - aT) / max(1e-4, b.t - aT)));
    for (let c = 0; c < nc; c++) out[c] = A[c] + (b.a[c] - A[c]) * k;
  }
  const model = {
    object, height: D.height, radius: D.radius, muzzle, type, tris: D.tris,
    play(name, duration = 0.9) {
      const C = D.clips; name = C[name] ? name : name === 'attack2' || name === 'charge' || name === 'slam' ? 'attack1' : /hit|parr/.test(name) ? 'hit' : 'attack1'; if (act && act.hold && name !== 'spawn') return;
      snap.set(cur); snapT = first ? 1 : 0; act = C[name]; actD = max(0.05, duration); snapD = min(0.14, actD * 0.22); actT = 0;
    },
    /** negative = walking backwards: the same steps, played in reverse. air: 1 while the feet are off the ground */
    setLocomotion(s, air = 0) { speedT = abs(s || 0); back = s < 0; airT = air; },
    hitFlash() { U.uFlash.value = 1; },
    setDissolve(k) { k = clamp(k); U.uDis.value = k; const on = k <= 0; for (const m of meshes) { if (m.material.isShaderMaterial) m.visible = k < 0.6; else { m.castShadow = on; m.visible = k < 0.999; } } },
    update(dt) {
      if (disp) return; dt = min(dt, 0.1); st.dt = dt; st.t += dt; U.uT.value += dt; st.speed = damp(st.speed, speedT, 9, dt); st.air = damp(st.air, airT, 7, dt);
      U.uFlash.value = max(0, U.uFlash.value - dt * 7.5);
      const e = object.matrixWorld.elements, yaw = object.rotation.y; if (first) { lastPos.set(e[12], e[13], e[14]); lastYaw = yaw; }
      if (dt > 0) { st.vy = damp(st.vy, clamp((e[13] - lastPos.y) / dt, -30, 30), 8, dt); st.turn = damp(st.turn, clamp(wrapAngle(yaw - lastYaw) / dt, -4, 4), 6, dt); const vx = clamp((e[12] - lastPos.x) / dt, -12, 12), vz = clamp((e[14] - lastPos.z) / dt, -12, 12), v = U.uVel.value; v.x = damp(v.x, -vx * 0.13, 6, dt); v.z = damp(v.z, -vz * 0.13, 6, dt); }
      lastYaw = yaw; lastPos.set(e[12], e[13], e[14]);
      pose.set(D.base); if (back) { st.dt = -dt; if (st.ph < 0.5) st.ph += 1; } D.loco(P, st);
      if (act) {
        actT += dt; const t = actT / actD; if (t >= 1 && !act.hold) { snap.set(cur); snapT = 0; snapD = 0.18; act = null; } else {
          sample(act, min(t, 1), cp); const out = act.hold ? 1 : 1 - smoothstep(0.82, 1, t), mv = smoothstep(0.4, 2, st.speed / S);
          for (let c = 0; c < nc; c++) { const m = act.mask[c]; if (m) { const w = out * (D.legCh[c] ? 1 - mv * act.free : 1) * (D.airCh?.[c] ? 1 - st.air : 1); pose[c] += (cp[c] - pose[c]) * w; } }
        }
      }
      if (snapT < 1) { snapT = min(1, snapT + dt / snapD); const k = EASE.io(snapT); for (let c = 0; c < nc; c++) cur[c] = snap[c] + (pose[c] - snap[c]) * k; } else cur.set(pose);
      const hc = rig.chan.heat; U.uHeat.value = max(0, cur[hc]); U.uFlame.value = max(0, (1 + cur[hc] * 0.12 + cur[hc + 1] * 0.45) * (1 - U.uDis.value * 1.6)); first = false; apply();
    },
    dispose() { if (disp) return; disp = true; object.removeFromParent(); skel.dispose(); mats.forEach((m) => m.dispose()); },
  };
  model.update(0); return model;
}

/* --------------------------------------------------------------- shared anatomy ----------------------------------------------------------- */
function armDefs(sh, ang, l1, l2, fing, clavX) {
  const d = [sin(ang), -cos(ang), 0], out = [];
  for (const [s, L] of [[1, 'L'], [-1, 'R']]) { const D = [d[0] * s, d[1], 0], a = [sh[0] * s, sh[1], sh[2]]; const b = add3(a, D, l1), c = add3(b, D, l2); out.push(['clav' + L, 'chest', [clavX * s, sh[1] - 0.01, sh[2]]], ['arm' + L, 'clav' + L, a, D], ['fore' + L, 'arm' + L, b], ['hand' + L, 'fore' + L, c]); if (fing) out.push(['fing' + L, 'hand' + L, add3(c, D, fing)]); }
  return out;
}
function legDefs(hip, l1, l2, z = 0) { const o = []; for (const [s, L] of [[1, 'L'], [-1, 'R']]) o.push(['thigh' + L, 'pelvis', [hip[0] * s, hip[1], hip[2]]], ['shin' + L, 'thigh' + L, [hip[0] * 1.08 * s, hip[1] - l1, hip[2] + z]], ['foot' + L, 'shin' + L, [hip[0] * 1.08 * s, hip[1] - l1 - l2, hip[2]]]); return o; }
function wingDefs(parent, W) { const o = []; for (const [s, L] of [[1, 'L'], [-1, 'R']]) { const m = (p) => [p[0] * s, p[1], p[2]]; o.push(['wa' + L, parent, m(W.a)], ['wb' + L, 'wa' + L, m(W.b)], ['wc' + L, 'wb' + L, m(W.c)]); W.f.forEach((t, i) => { o.push([`wf${i}` + L, 'wc' + L, m(W.c)], [`wt${i}` + L, `wf${i}` + L, m(mixv(W.c, t, 0.5))]); }); } return o; }
/** bat wing: bones as tapered sweeps + membranes with veins (uv.x = translucency, scalloped trailing edge) */
function buildWing(B, W, { r = 0.03, nu = 6, nv = 10, col, bone, sag = 0.1, uvs = 0.6, glow = 0.25, body, seg = 7 }) {
  const fin = (i, t) => { const a = W.c, b = W.f[i], bow = sin(t * PI) * 0.07; return [lerp(a[0], b[0], t) + bow * (i < 2 ? 0.4 : 1.2), lerp(a[1], b[1], t) + bow * (i < 2 ? 1.4 : 0.4), lerp(a[2], b[2], t) + bow]; };
  const fw = (i, t) => { const k = smoothstep(0.35, 0.65, t); return [[`wf${i}L`, 1 - k], [`wt${i}L`, k]]; };
  const bfx = [0.12, 0, 0.55, 0];
  B.add('flesh', sweep([add3(W.a, [-0.03, -0.05, 0.02]), mixv(W.a, W.b, 0.35), mixv(W.a, W.b, 0.75), W.b], [r * 1.5, r * 1.9, r * 1.1, r * 1.15], { rings: 7, seg: seg + 1 }), (x, y) => [['waL', 1]], { col: bone, fx: bfx, mir: true });
  B.add('flesh', sweep([W.b, add3(mixv(W.b, W.c, 0.35), [0, 0, 0.01]), mixv(W.b, W.c, 0.8), W.c], [r * 1.2, r * 1.35, r * 0.85, r * 1.1], { rings: 7, seg: seg + 1 }), 'wbL', { col: bone, fx: bfx, mir: true });
  B.add('flesh', sweep([W.c, add3(W.c, [0.02, r * 3.5, r * 2]), add3(W.c, [-0.02, r * 7, r * 5])], [r * 0.8, r * 0.55, 0.001], { rings: 5, seg: 6 }), 'wcL', { col: [0.12, 0.1, 0.09], fx: [0, 0, 0.35, 0], mir: true });
  W.f.forEach((_, i) => { const P = []; for (let k = 0; k <= 5; k++) P.push(fin(i, k / 5)); const g = sweep(P, [r * 0.85, r * 0.55, r * 0.62, r * 0.4, r * 0.3, 0.002], { rings: 9, seg: 6 }); const n = g.tv; B.add('flesh', g, (x, y, z, q) => fw(i, n[q]), { col: bone, fx: bfx, mir: true }); });
  const patch = (fa, wa, fb, wb, sc) => {
    const g = { p: [], i: [], uv: [] }, wt = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, t = (j / nv) * (1 - sc * Math.pow(sin(u * PI), 0.8)), a = fa(t), b = fb(t), p = mixv(a, b, u); p[2] -= sag * sin(u * PI) * sin(min(1, t * 1.2) * PI * 0.75); g.p.push(...p); g.uv.push(p[0] / uvs, p[1] / uvs); const m = new Map(); for (const [n, w] of wa(t)) m.set(n, w * (1 - u)); for (const [n, w] of wb(t)) m.set(n, (m.get(n) || 0) + w * u); wt.push([...m].sort((x, y) => y[1] - x[1]).slice(0, 4)); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i; g.i.push(a, a + 1, a + nu + 2, a, a + nu + 2, a + nu + 1); }
    calcN(g); B.add('wing', g, (x, y, z, i) => wt[i], { col, fx: [glow, 0, 0.62, 0], mir: true, vary: 0.3, shade: (x, y, z, i) => 0.7 + 0.6 * (floor(i / (nu + 1)) / nv) });
  };
  const nf = W.f.length; for (let i = 0; i < nf - 1; i++) patch((t) => fin(i, t), (t) => fw(i, t), (t) => fin(i + 1, t), (t) => fw(i + 1, t), 0.2);
  const path = [W.c, W.b, W.a, W.hip], pw = (t) => { const f = t * 3; return f < 1 ? [['wcL', 0.3 * (1 - f)], ['wbL', 0.7 + 0.3 * f]] : f < 2 ? [['wbL', max(0, 0.5 - (f - 1))], ['waL', 0.5 + 0.5 * min(1, (f - 1) * 2)]] : [['waL', 3 - f], [body, f - 2]]; };
  patch((t) => fin(nf - 1, t), (t) => fw(nf - 1, t), (t) => { const f = t * 3, i = min(2, floor(f)); return mixv(path[i], path[i + 1], f - i); }, pw, 0.12);
}
/** clawed digits in the hand/foot neutral frame */
function claw(B, bone, base, tip, r, o = {}) { const m = add3(mixv(base, tip, 0.5), o.bend || [0, 0.012, 0]); B.add('flesh', sweep([base, m, tip], [r, r * 0.75, 0.0008], { rings: 4, seg: 6, up: o.up || [1, 0, 0.01] }), bone, { col: o.col || [0.05, 0.04, 0.035], col2: o.col2 || [0.16, 0.13, 0.1], fx: o.fx || [0, 0, 0.32, 0], mir: o.mir !== false, local: o.local }); }

/* biped walk/run: foot targets that do not slide, pelvis bob, counter-rotating trunk */
function bipedGait(p, st, { S, base = 0.55, stride = 0.95, lift = 0.13, arm = 0.2, weapon = false, shield = false, lean = 0.03, stance = 0.16 }) {
  const v = st.speed / S, run = smoothstep(2.2, 4.2, v), mv = smoothstep(0.05, 0.6, v), len = stride * (0.55 + 0.45 * smoothstep(0, 2, v)) + run * 0.9, f = v > 0.01 ? v / (len * 2 * lerp(0.62, 0.42, run) / lerp(0.62, 0.42, run)) : 0;
  st.ph = (st.ph + f * st.dt) % 1; const duty = lerp(0.62, 0.42, run), half = (v / max(f, 0.05)) * duty * 0.5;
  for (const [L, o, s] of [['L', 0, 1], ['R', 0.5, -1]]) {
    const q = (st.ph + o) % 1; let z, y = 0, pt = 0; if (q < duty) { const k = q / duty; z = lerp(half, -half, k); pt = k < 0.12 ? -0.25 * (1 - k / 0.12) : smoothstep(0.65, 1, k) * 0.55; } else { const k = (q - duty) / (1 - duty); z = lerp(-half, half, k * k * (3 - 2 * k)); y = sin(k * PI) * (lift + run * 0.14); pt = lerp(0.7 + run * 0.5, -0.25, k); }
    const bx = p.get('foot' + L, 0), bz = p.get('foot' + L, 2); p.add('foot' + L, -bx * mv * 0.75, y * mv, (z - bz) * mv); p.add('toe' + L, pt * mv);
  }
  const a = st.ph * PI * 2, c = cos(a), s2 = cos(a * 2 - 0.6), idle = 1 - mv, br = sin(st.t * 1.7);
  p.add('pos', cos(a + 0.4) * -0.025 * mv, mv * (-0.035 - run * 0.03 + s2 * -(0.022 + 0.03 * run)) - idle * 0.012 * (1 - br), 0);
  p.add('pelvis', 0, c * -0.12 * mv, sin(a) * 0.04 * mv); p.add('spine', mv * lean + run * 0.16, c * 0.08 * mv, 0); p.add('chest', idle * br * 0.018 + run * 0.05, c * 0.13 * mv, sin(a) * -0.03 * mv); p.add('head', -mv * lean - run * 0.15 - br * 0.012 * idle, c * -0.08 * mv + sin(st.t * 0.6) * 0.1 * idle, 0);
  p.add('armL', 0, br * 0.012 * idle + mv * s2 * 0.02, -c * arm * mv * (shield ? 0.2 : 1)); p.add('armR', 0, br * 0.012 * idle + mv * s2 * 0.02, c * arm * mv * (weapon ? 0.6 : 1));
  return { mv, run, c, a, br, idle };
}

/* ================================================================= IMP ==================================================================== */
const BUILD = {};
BUILD.imp = () => {
  const W = { a: [0.055, 0.86, -0.075], b: [0.26, 1.04, -0.16], c: [0.44, 1.24, -0.14], f: [[1.0, 1.2, -0.26], [0.93, 0.78, -0.28], [0.68, 0.5, -0.26], [0.42, 0.42, -0.22]], hip: [0.04, 0.54, -0.1] };
  const tail = [[0, 0.53, -0.07], [0, 0.46, -0.16], [0, 0.41, -0.27], [0, 0.4, -0.38], [0, 0.44, -0.49]];
  const rig = new Rig([['pelvis', null, [0, 0.55, 0]], ['spine', 'pelvis', [0, 0.64, 0.005]], ['chest', 'spine', [0, 0.75, 0.0]], ['neck', 'chest', [0, 0.9, 0.02]], ['head', 'neck', [0, 0.97, 0.055]], ['jaw', 'head', [0, 0.985, 0.075]],
    ...armDefs([0.125, 0.86, 0], 0.75, 0.18, 0.18, 0.05, 0.04), ...legDefs([0.06, 0.53, 0], 0.2, 0.2), ...tail.map((t, i) => ['tail' + i, i ? 'tail' + (i - 1) : 'pelvis', t]), ...wingDefs('chest', W)]);
  for (const [s, L] of [[1, 'L'], [-1, 'R']]) rig.arms.push({ id: L, bones: ['arm' + L, 'fore' + L, 'hand' + L], pole: [0.45 * s, -0.25, -0.85], mode: 'fk' });
  rig.finish();
  const S = new Sculpt(rig, { k: 0.028, soft: 0.022, noise: 0.0022, nf: 26, ao: 0.05 }), p = (n) => rig.p(n), B = new Builder(rig);
  const skin = [0.1, 0.031, 0.025], dark = [0.055, 0.024, 0.022], fxS = [0.35, 0, 0.55, 0];
  S.style(skin, fxS);
  S.ell('pelvis', [0, 0.545, -0.005], [0.066, 0.055, 0.052]).ell('spine', [0, 0.645, 0], [0.052, 0.075, 0.042], { col: dark }).ell('chest', [0, 0.785, -0.005], [0.092, 0.1, 0.075], { fx: [0.7, 0, 0.55, 0] });
  S.ell('chest', [0.042, 0.825, 0.05], [0.05, 0.036, 0.03], { mir: true, k: 0.012 }).ell('chest', [0.075, 0.77, -0.04], [0.035, 0.085, 0.035], { mir: true, k: 0.02 });
  for (let i = 0; i < 4; i++) S.cone('chest', [0.018, 0.765 - i * 0.026, 0.064 - i * 0.006], [0.076 - i * 0.004, 0.755 - i * 0.03, 0.02], 0.0085, 0.0075, { mir: true, k: 0.01, col: [0.24, 0.07, 0.05] });
  for (let i = 0; i < 6; i++) S.ell(i < 2 ? 'spine' : 'chest', [0, 0.62 + i * 0.048, -0.05 - 0.022 * sin(i * 0.6)], [0.012, 0.014, 0.018], { k: 0.012, col: dark });
  for (let i = 0; i < 3; i++) S.ell('spine', [0.018, 0.69 - i * 0.036, 0.035], [0.017, 0.016, 0.012], { mir: true, k: 0.01 });
  S.cone('neck', [0, 0.87, 0.0], [0, 0.985, 0.045], 0.045, 0.037).cone('neck', [0.035, 0.87, 0.02], [0.02, 0.97, 0.05], 0.013, 0.01, { mir: true, k: 0.012 }).cone('clavL', [0.02, 0.88, -0.02], [0.11, 0.875, -0.005], 0.032, 0.03, { mir: true });
  const a = p('armL'), e = p('foreL'), h = p('handL'), al = (A, C, t, o = [0, 0, 0]) => add3(mixv(A, C, t), o);
  S.cone('armL', a, e, 0.034, 0.022, { mir: true }).ell('armL', a, [0.043, 0.045, 0.043], { mir: true }).ell('armL', al(a, e, 0.5, [0, 0, 0.014]), [0.022, 0.05, 0.02], { rot: [0, 0, 0.75], mir: true, k: 0.012 });
  S.cone('foreL', e, h, 0.024, 0.0145, { mir: true, col: dark }).ell('foreL', al(e, h, 0.28, [0.008, 0.008, 0.004]), [0.025, 0.055, 0.024], { rot: [0, 0, 0.75], mir: true, k: 0.015 }).ell('foreL', e, [0.02, 0.02, 0.022], { mir: true, k: 0.01 });
  const hd = [sin(0.75), -cos(0.75), 0], H = (d, z, y = 0) => add3(add3(h, hd, d), [-hd[1] * y, hd[0] * y, z]);
  S.style(dark, [0.5, 0, 0.5, 0]); S.cone('handL', H(0.012, 0), H(0.045, 0), 0.0175, 0.022, { mir: true, k: 0.015 }); S.o.soft = 0.012;
  for (const z of [-0.024, -0.008, 0.009, 0.024]) { S.cone('handL', H(0.045, z), H(0.075, z * 1.35, 0.004), 0.0095, 0.0085, { mir: true, k: 0.008 }).cone('fingL', H(0.075, z * 1.35, 0.004), H(0.115, z * 1.6, -0.006), 0.0085, 0.0068, { mir: true, k: 0.006 }); claw(B, 'fingL', H(0.108, z * 1.55, -0.003), H(0.168, z * 1.75, -0.034), 0.0078, { bend: [0.008, 0.008, 0] }); }
  S.cone('handL', H(0.02, 0.018), H(0.055, 0.043, -0.012), 0.0095, 0.0075, { mir: true, k: 0.008 }); claw(B, 'handL', H(0.05, 0.04, -0.01), H(0.095, 0.056, -0.034), 0.0075, { bend: [0.006, 0.006, 0] }); S.o.soft = 0.022;
  const t = p('thighL'), n = p('shinL'), f = p('footL'); S.style(skin, fxS);
  S.cone('thighL', t, n, 0.046, 0.026, { mir: true }).ell('thighL', al(t, n, 0.35, [0.006, 0, 0.016]), [0.036, 0.075, 0.032], { mir: true, k: 0.015 }).ell('shinL', n, [0.026, 0.03, 0.028], { mir: true, k: 0.012 }).cone('shinL', n, f, 0.026, 0.015, { mir: true, col: dark }).ell('shinL', al(n, f, 0.3, [0, 0, -0.017]), [0.022, 0.05, 0.022], { mir: true, k: 0.015 });
  S.style(dark, [0.4, 0, 0.5, 0]).cone('footL', f, add3(f, [0, -0.06, 0.035]), 0.0165, 0.02, { mir: true, k: 0.015 });
  for (const x of [-0.022, 0, 0.022]) { const q = add3(f, [x, -0.075, 0.075]); S.cone('footL', add3(f, [x * 0.6, -0.058, 0.035]), q, 0.012, 0.009, { mir: true, k: 0.008 }); claw(B, 'footL', add3(q, [0, 0, -0.006]), add3(q, [x * 0.4, -0.022, 0.045]), 0.0085, { up: [1, 0, 0] }); } claw(B, 'footL', add3(f, [0, -0.05, -0.005]), add3(f, [0, -0.07, -0.05]), 0.009, {});
  tail.push([0, 0.52, -0.6]); { const g = sweep([[0, 0.55, -0.02], ...tail], [0.034, 0.029, 0.0235, 0.018, 0.0135, 0.0105, 0.008], { rings: 18, seg: 7, ridge: 0.08, ridges: 18, up: [1, 0, 0] }); B.add('flesh', g, (x, y, z, i) => { const f = clamp(g.tv[i] * 6 - 1, 0, 4.99), k = min(4, floor(f)), u = f - k; return k ? [['tail' + k, 0.5 + 0.5 * min(1, u * 2)], ['tail' + (k - 1), 0.5 - 0.5 * min(1, u * 2)]] : [['tail0', 1]]; }, { col: skin, col2: dark, fx: [0.4, 0, 0.5, 0] }); }
  B.add('flesh', sweep([[0, 0.51, -0.585], [0, 0.545, -0.63], [0, 0.575, -0.67], [0, 0.63, -0.73]], [[0.008, 0.008], [0.04, 0.012], [0.03, 0.009], [0.001, 0.001]], { rings: 7, seg: 8, up: [0, 0.6, 0.8] }), 'tail4', { col: dark, fx: [0.3, 0, 0.4, 0] });
  // head: long goblinoid skull, sunken burning eyes, split maw
  S.style(skin, [0.25, 0, 0.5, 0]); S.o.soft = 0.015; const J = { soft: 0.006, k: 0.012 };
  S.ell('head', [0, 1.045, 0.045], [0.066, 0.062, 0.078]).ell('head', [0, 1.02, 0.11], [0.05, 0.03, 0.055], { k: 0.02 }).cone('head', [0, 1.05, 0.115], [0, 1.013, 0.182], 0.018, 0.0135, { k: 0.015 }).ell('head', [0.012, 1.006, 0.176], [0.013, 0.009, 0.012], { mir: true, k: 0.008 });
  S.cone('head', [0.006, 1.058, 0.13], [0.058, 1.083, 0.088], 0.0135, 0.011, { mir: true, k: 0.01, col: dark }).ell('head', [0.05, 1.012, 0.088], [0.021, 0.014, 0.034], { mir: true, rot: [0, 0.5, 0.2], k: 0.012 });
  S.cone('jaw', [0.045, 0.985, 0.06], [0.026, 0.957, 0.145], 0.017, 0.013, { mir: true, ...J }).cone('jaw', [-0.022, 0.955, 0.15], [0.022, 0.955, 0.15], 0.0135, 0.0135, J).cone('jaw', [0, 0.948, 0.158], [0, 0.925, 0.168], 0.011, 0.005, J).ell('jaw', [0, 0.972, 0.095], [0.035, 0.012, 0.05], J);
  S.ell(null, [0, 0.99, 0.15], [0.046, 0.0085, 0.062], { cut: true, k: 0.006, paint: true, soft: 0.008, col: [0.05, 0.005, 0.0], fx: [0, 0.5, 0.6, 0] }).ell(null, [0.03, 1.041, 0.137], [0.021, 0.0125, 0.022], { cut: true, k: 0.008, rot: [0, 0.35, 0.35], mir: true, paint: true, soft: 0.02, col: [0.02, 0, 0], fx: [0, 0.1, 0.5, 0] }).ell(null, [0.007, 1.01, 0.196], [0.004, 0.005, 0.01], { cut: true, k: 0.004, mir: true });
  B.add('flesh', blob([0.0295, 1.04, 0.1235], [0.0125, 0.0092, 0.0105], 8), 'head', { col: [0.1, 0.02, 0], fx: [0, 1, 0.3, 0], mir: true, vary: 0 });
  const R = rng(5); for (let i = 0; i < 6; i++) { const x = 0.006 + i * 0.0068, z = 0.178 - i * i * 0.0022, big = i === 2 ? 1.9 : 0.8 + R() * 0.5; for (const [bn, y, s] of [['head', 1.001, -1], ['jaw', 0.963, 1]]) B.add('flesh', sweep([[x, y, z - (s > 0 ? 0.01 : 0)], [x * 1.05, y + s * 0.011 * big, z - (s > 0 ? 0.004 : -0.004)], [x, y + s * 0.02 * big, z - (s > 0 ? 0.008 : 0)]], [0.0042, 0.0032, 0.0004], { rings: 2, seg: 5 }), bn, { col: [0.5, 0.4, 0.27], fx: [0, 0, 0.4, 0], mir: true }); }
  const hornC = { col: [0.055, 0.045, 0.04], col2: [0.2, 0.15, 0.11], fx: [0.15, 0, 0.42, 0], mir: true };
  B.add('flesh', sweep([[0.034, 1.075, 0.065], [0.068, 1.135, 0.05], [0.098, 1.185, -0.005], [0.1, 1.215, -0.075], [0.075, 1.255, -0.125]], [0.02, 0.0185, 0.0145, 0.0095, 0.0008], { rings: 20, seg: 9, ridge: 0.13, ridges: 10 }), 'head', hornC);
  B.add('flesh', sweep([[0.02, 1.075, 0.105], [0.027, 1.1, 0.118], [0.03, 1.13, 0.112]], [0.0095, 0.007, 0.0005], { rings: 4, seg: 6 }), 'head', hornC);
  B.add('flesh', sweep([[0.055, 1.03, 0.035], [0.105, 1.05, 0.012], [0.155, 1.075, -0.03], [0.21, 1.115, -0.075]], [[0.009, 0.012], [0.005, 0.03], [0.004, 0.022], [0.0005, 0.001]], { rings: 8, seg: 8, up: [0.2, 0.8, -0.5] }), 'head', { col: skin, col2: dark, fx: [0.1, 0, 0.55, 0], mir: true });
  const box = [[-0.075, 0.915, -0.05], [0.075, 1.2, 0.3]]; B.body('flesh', S.mesh(0.0215, { hole: box })); B.body('flesh', S.mesh(0.0102, { box }));
  buildWing(B, W, { r: 0.0135, nu: 5, nv: 8, col: [0.075, 0.02, 0.016], bone: dark, sag: 0.05, uvs: 0.75, glow: 0.16, body: 'pelvis', seg: 6 });
  for (const s of ['L', 'R']) { B.flame('hand' + s, [0, -0.07, 0.01], 0.13, { local: true }); B.flame('hand' + s, [0, -0.1, -0.01], 0.17, { local: true }); }
  B.flame('tail4', [0, 0.57, -0.66], 0.12); B.flame('chest', [0, 0.88, -0.08], 0.1);
  const base = { pos: [0, 0.1, 0], pelvis: [0.12], spine: [0.12], chest: [0.12], neck: [-0.05], head: [-0.2], jaw: [0.14], arm2: [0.3, -0.5, 0.62], el2: [0.5, 0, 0], hand2: [-0.3, 0, 0.1], fing2: [-0.45], thigh2: [-0.75, 0, 0.16], shin2: [1.25], foot2: [0.55], tail0: [0.3], tail1: [0.1], tail2: [-0.2], tail3: [-0.3], tail4: [-0.3], wa2: [0, 0.25, 0.05] };
  delete base.foot2; base.footL = [0.55]; base.footR = [0.55];
  const clips = {
    attack1: [[0.36, { pos: [0, 0.2, -0.12], pelvis: [-0.05, -0.35], chest: [-0.1, -0.6, -0.1], head: [0, 0.6], jaw: [0.5], armR: [-0.62, 0.62, -0.05], handR: [0.5], fingR: [-0.1], armL: [0.2, -0.2, 0.7], wa2: [0, 0.7, 0.45], heat: [0.8], thigh2: [-1.1, 0, 0.2] }], [0.43, { pos: [0, 0.22, -0.16], pelvis: [-0.08, -0.4], chest: [-0.12, -0.7, -0.1], head: [0, 0.65], jaw: [0.6], armR: [-0.62, 0.68, -0.15], handR: [0.6], fingR: [0], armL: [0.2, -0.2, 0.7], wa2: [0, 0.75, 0.5], heat: [1], thigh2: [-1.1, 0, 0.2] }, 'lin'],
      [0.51, { pos: [0, 0.05, 0.28], pelvis: [0.3, 0.25], chest: [0.35, 0.45], head: [-0.4, -0.4], jaw: [0.35], armR: [0.0, 0.0, 0.98], handR: [-0.2], fingR: [-0.5], armL: [0.5, -0.5, -0.3], wa2: [0, -0.25, -0.35], heat: [0.8], thigh2: [-0.1, 0, 0.1] }, 'in'], [0.62, { pos: [0, 0.02, 0.32], pelvis: [0.35, 0.4], chest: [0.4, 0.7], head: [-0.45, -0.8], armR: [0.62, -0.6, 0.4], handR: [-0.5], fingR: [-0.8], armL: [0.5, -0.4, -0.4], wa2: [0, -0.1, -0.2], thigh2: [0.1, 0, 0.1] }, 'out'], [1, {}]],
    attack2: [[0.38, { pos: [0, 0.32, -0.1], pelvis: [-0.35], chest: [-0.25], head: [0.35], jaw: [0.6], arm2: [0.6, 0.75, -0.05], hand2: [0.5], fing2: [0], wa2: [0, 0.8, 0.6], thigh2: [-1.5, 0, 0.25], shin2: [1.7], heat: [1] }], [0.43, { pos: [0, 0.36, -0.12], pelvis: [-0.4], chest: [-0.28], head: [0.4], jaw: [0.7], arm2: [0.6, 0.8, -0.15], hand2: [0.6], fing2: [0], wa2: [0, 0.85, 0.65], thigh2: [-1.5, 0, 0.25], shin2: [1.7], heat: [1.1] }, 'lin'], [0.51, { pos: [0, 0.0, 0.35], pelvis: [0.55], chest: [0.4], head: [-0.7], jaw: [0.4], arm2: [0.12, -0.15, 0.98], hand2: [-0.3], fing2: [-0.6], wa2: [0, -0.2, -0.5], thigh2: [0.2, 0, 0.15], shin2: [0.5], heat: [0.9] }, 'in'], [0.66, { pos: [0, 0.0, 0.3], pelvis: [0.5], chest: [0.45], head: [-0.7], arm2: [0.3, -0.85, 0.35], hand2: [-0.5], fing2: [-0.9], wa2: [0, 0.1, 0] }, 'out'], [1, {}]],
    cast: [[0.3, { pos: [0, 0.2, -0.05], pelvis: [-0.1], chest: [-0.2, -0.2], head: [0.05, 0.2], jaw: [0.3], armR: [-0.1, 0.25, 0.62], armL: [0.15, -0.2, 0.7], handR: [-1.1], handL: [-0.9], fing2: [-0.2], wa2: [0, 0.6, 0.4], heat: [0.9, 0.7] }], [0.43, { pos: [0, 0.24, -0.12], pelvis: [-0.2, -0.3], chest: [-0.25, -0.5], head: [0.15, 0.7], jaw: [0.6], armR: [-0.45, 0.68, -0.25], armL: [0.05, 0.05, 0.9], handR: [0.8], fing2: [-0.1], wa2: [0, 0.75, 0.55], heat: [1.6, 1.4] }], [0.5, { pos: [0, 0.12, 0.16], pelvis: [0.2, 0.25], chest: [0.25, 0.4], head: [-0.3, -0.4], jaw: [0.5], armR: [0.05, 0.12, 0.98], armL: [0.45, -0.5, -0.2], handR: [-0.9], fingR: [0.2], wa2: [0, -0.15, -0.3], heat: [1.5, 0.8] }, 'in'], [0.66, { pos: [0, 0.1, 0.14], pelvis: [0.22, 0.3], chest: [0.28, 0.5], head: [-0.3, -0.6], armR: [0.2, -0.2, 0.9], armL: [0.45, -0.5, -0.2], handR: [-0.4], heat: [0.4] }, 'out'], [1, {}]],
    roar: [[0.3, { pos: [0, 0.05, 0], chest: [0.4], head: [0.2], jaw: [0.05], arm2: [-0.05, -0.35, 0.6], wa2: [0, 0.9, -0.2], heat: [0.4] }], [0.48, { pos: [0, 0.25, 0], pelvis: [-0.15], chest: [-0.35], head: [-0.4], jaw: [0.95], arm2: [0.75, 0.15, 0.2], hand2: [-0.6], fing2: [0.2], wa2: [0, -0.1, 0.35], heat: [1.3, 0.5] }, 'out'], [0.8, { pos: [0, 0.24, 0], pelvis: [-0.15], chest: [-0.38], head: [-0.45, 0.1], jaw: [1], arm2: [0.78, 0.18, 0.15], hand2: [-0.6], fing2: [0.2], wa2: [0, -0.1, 0.4], heat: [1.3, 0.5] }], [1, {}]],
    hit: [[0.25, { pos: [0, 0.12, -0.16], pelvis: [-0.35], chest: [-0.35, 0.25], head: [-0.3, 0.3], jaw: [0.6], arm2: [0.6, -0.3, 0.5], thigh2: [-1.2, 0, 0.3], wa2: [0, -0.2, 0.2] }, 'out'], [1, {}]],
    stagger: [[0.15, { pos: [0, 0.0, -0.18], pelvis: [-0.5, 0.2], chest: [-0.4, 0.2], head: [-0.5], jaw: [0.7], arm2: [0.8, 0.1, 0.3], wa2: [0, -0.3, 0.5], thigh2: [-1.2, 0, 0.35] }, 'out'], [0.45, { pos: [0, -0.12, -0.1], pelvis: [0.3, -0.1, 0.2], chest: [0.4], head: [0.5, 0, 0.3], arm2: [0.3, -0.9, 0.2], wa2: [0, 0.8, -0.3] }], [0.8, { pos: [0, -0.1, -0.08], pelvis: [0.3, 0.1, -0.15], chest: [0.4], head: [0.45, 0, -0.25], arm2: [0.3, -0.9, 0.2], wa2: [0, 0.6, -0.2] }], [1, {}]],
    spawn: [[0.001, { pos: [0, -0.1, 0], pelvis: [0.9], chest: [0.7], head: [0.6], arm2: [-0.1, -0.3, 0.45], thigh2: [-2, 0, 0], shin2: [2.1], wa2: [0.2, -1.3, -0.4], heat: [2, 0.5] }], [0.4, { pos: [0, 0.05, 0], pelvis: [0.7], chest: [0.6], head: [0.5], arm2: [-0.1, -0.3, 0.45], thigh2: [-2, 0, 0], shin2: [2.1], wa2: [0.2, -1.2, -0.3], heat: [2, 0.8] }], [0.65, { pos: [0, 0.3, 0], pelvis: [-0.2], chest: [-0.35], head: [-0.4], jaw: [1], arm2: [0.8, 0.2, 0.1], wa2: [0, 0.1, 0.5], heat: [1.2, 0.5] }, 'out'], [1, {}]],
    die: [[0.18, { pos: [0, 0.2, -0.1], pelvis: [-0.6], chest: [-0.5], head: [-0.6], jaw: [1], arm2: [0.85, 0.3, 0.1], wa2: [0, 0, 0.6], thigh2: [-0.5, 0, 0.3], shin2: [0.6], heat: [0.8] }, 'out'], [0.55, { pos: [0, -0.4, -0.1], pelvis: [-1.35, 0.2], chest: [-0.15], head: [-0.2], jaw: [0.8], arm2: [0.8, 0, 0.3], wa2: [0, -0.15, 0.1], thigh2: [-0.7, 0, 0.35], shin2: [1.2], heat: [0.2] }, 'in'], [0.68, { pos: [0, -0.43, -0.1], pelvis: [-1.5, 0.2], chest: [0.05], head: [0.1, 0.5], jaw: [0.6], arm2: [0.9, -0.1, -0.05], fing2: [-0.8], wa2: [0, 0.05, -0.2], wf0L: [0, 0, -0.3], wf0R: [0, 0, 0.3], thigh2: [-0.5, 0, 0.55], shin2: [1.1], tail0: [1.2], heat: [0, -0.9] }, 'out'], [1, { pos: [0, -0.44, -0.1], pelvis: [-1.52, 0.2], chest: [0.05], head: [0.12, 0.7], jaw: [0.45], arm2: [0.9, -0.1, -0.08], fing2: [-1], wa2: [0, 0.08, -0.25], wf0L: [0, 0, -0.4], wf0R: [0, 0, 0.4], thigh2: [-0.4, 0, 0.6], shin2: [1], tail0: [1.2], heat: [0, -1] }]],
  }; clips.slam = clips.attack2; clips.charge = [[0.4, { pos: [0, 0.25, -0.1], pelvis: [-0.2], chest: [-0.2], jaw: [0.4], arm2: [0.5, 0.2, -0.4], wa2: [0, 0.8, 0.5], heat: [1] }], [0.5, { pos: [0, 0.05, 0.15], pelvis: [0.8], chest: [0.3], head: [-0.9], jaw: [0.9], arm2: [0.3, 0, 0.9], wa2: [0, 0.6, 0.1], thigh2: [0.2, 0, 0.1], shin2: [0.4], heat: [1.2] }, 'in'], [0.85, { pos: [0, 0.05, 0.15], pelvis: [0.8], chest: [0.3], head: [-0.9], jaw: [0.9], arm2: [0.3, 0, 0.9], wa2: [0, 0.6, 0.1], thigh2: [0.2, 0, 0.1], shin2: [0.4], heat: [1] }], [1, {}]];
  const loco = (P, st) => {
    const v = smoothstep(0.2, 5, st.speed); st.ph = (st.ph + st.dt * lerp(2.3, 3.6, v)) % 1; const a = st.ph * PI * 2, fl = sin(a), lag = sin(a - 0.9), lag2 = sin(a - 1.6), t = st.t;
    P.add('pos', sin(t * 0.9) * 0.03, sin(a + PI) * 0.035 + sin(t * 1.3) * 0.035, 0); P.add('pelvis', v * 0.55, 0, clamp(-st.turn * 0.12, -0.35, 0.35)); P.add('chest', fl * 0.05 + v * 0.1); P.add('head', -v * 0.55 - fl * 0.04, sin(t * 0.8) * 0.15 * (1 - v)); P.add('jaw', 0.06 * sin(t * 2.1));
    P.add2('wa', 0, fl * 0.42 + 0.08, fl * 0.5); P.add2('wb', 0, lag * 0.24, lag * 0.2 - 0.05); P.add2('wc', 0, lag * 0.2); for (let i = 0; i < 4; i++) { P.add2('wf' + i, 0, lag2 * 0.2, -0.05 * i * lag2); P.add2('wt' + i, 0, lag2 * 0.25); }
    P.add2('thigh', v * 0.65 + lag * 0.07, 0, 0); P.add('thighL', sin(t * 1.9) * 0.1); P.add('thighR', sin(t * 1.9 + 2) * 0.1); P.add2('shin', v * -0.5 + lag2 * 0.1); P.add('armL', 0, sin(t * 1.7) * 0.05, -v * 0.35); P.add('armR', 0, sin(t * 1.7 + 1) * 0.05, -v * 0.35);
    for (let i = 0; i < 5; i++) P.add('tail' + i, sin(t * 2.1 - i * 0.7) * 0.13 - v * 0.05, sin(t * 1.5 - i * 0.8) * 0.2 - st.turn * 0.05);
  };
  return finishDef(rig, B, base, clips, loco, { height: 1.2, radius: 0.35, bound: 1.8, muzzle: ['handR', [0, -0.12, 0.02]], maps: { flesh: 'skin', wing: 'leather' }, scl: { flesh: 5 }, cs: 1.9, wind: 0.008 });
};
/* ============================================================== EMBERKNIGHT ================================================================ */
const IRON = { col: [0.105, 0.092, 0.088], fx: [0.1, 0, 0.42, 0.82], wear: 0.6, vary: 0.3 }, IRON2 = { col: [0.066, 0.057, 0.055], fx: [0.16, 0, 0.5, 0.75], wear: 0.7, vary: 0.35 };
const GLOW = { col: [0.12, 0.02, 0], fx: [0, 0.62, 0.4, 0], vary: 0 }, HORN = { col: [0.05, 0.042, 0.038], col2: [0.19, 0.145, 0.11], fx: [0.12, 0, 0.4, 0] };
function flamberge(B, bone, len, w, th, { gz = 0.06, grip = 0.2, guard = 0.16, y = -0.07, flames = 7, fs = 0.3 }) {
  const P = [], R = [], n = 14; for (let i = 0; i <= n; i++) { const t = i / n; P.push([0, y, gz + len * t]); const taper = t < 0.86 ? lerp(1, 0.74, t / 0.86) : lerp(0.74, 0.0, (t - 0.86) / 0.14); R.push([th * (1 - t * 0.55) * (t > 0.985 ? 0.1 : 1), max(0.0015, w * taper * (1 + (t > 0.05 && t < 0.88 ? 0.16 * sin(t * 26) : 0)))]); }
  B.add('metal', sweep(P, R, { rings: 26, seg: 4, up: [0, 1, 0], flat: true }), bone, { local: true, col: [0.11, 0.075, 0.065], col2: [0.2, 0.09, 0.06], fx: [0.75, 0.0, 0.32, 0.8], fx2: [1, 0.12, 0.3, 0.6], vary: 0.2 });
  for (const s of [-1, 1]) B.add('metal', sweep([[s * th * 0.62, y, gz + 0.02], [s * th * 0.62, y, gz + len * 0.4], [s * th * 0.42, y, gz + len * 0.8]], [[0.006, w * 0.2], [0.007, w * 0.15], [0.002, 0.002]], { rings: 6, seg: 5, up: [0, 1, 0] }), bone, { local: true, ...GLOW });
  B.add('metal', sweep([[0, y - guard, gz + 0.075], [0, y - guard * 0.5, gz + 0.012], [0, y, gz - 0.005], [0, y + guard * 0.5, gz + 0.012], [0, y + guard, gz + 0.075]], [[0.002, 0.002], [0.017, 0.02], [0.026, 0.032], [0.017, 0.02], [0.002, 0.002]], { rings: 14, seg: 6, up: [1, 0, 0] }), bone, { local: true, ...IRON2 });
  B.add('flesh', sweep([[0, y, gz], [0, y, gz - grip]], [0.0165, 0.0155], { rings: 8, seg: 7, up: [0, 1, 0], ridge: 0.2, ridges: 8 }), bone, { local: true, col: [0.07, 0.035, 0.025] });
  B.add('metal', sweep([[0, y, gz - grip + 0.01], [0, y, gz - grip - 0.02], [0, y, gz - grip - 0.05], [0, y, gz - grip - 0.085]], [0.014, 0.032, 0.024, 0.001], { rings: 6, seg: 7, up: [0, 1, 0] }), bone, { local: true, ...IRON2 });
  for (let i = 0; i < flames; i++) B.flame(bone, [0, y, gz + len * (0.08 + 0.9 * i / flames)], fs * (0.75 + 0.45 * sin((i / flames) * PI)), { local: true });
}
function fist(S, B, rig, bone, sc, o) { // closed hand gripping something along neutral +Z
  const b = rig.bones[rig.id[bone]], iq = b.R.clone().invert(), l = (p) => { const v = v3(p).multiplyScalar(sc).applyQuaternion(iq); return [b.h[0] + v.x, b.h[1] + v.y, b.h[2] + v.z]; }, s = bone.endsWith('L') ? 1 : -1;
  S.cone(bone, l([0.016 * s, -0.02, 0]), l([0.03 * s, -0.075, 0]), 0.034 * sc, 0.032 * sc, { k: 0.02 * sc, ...o });
  for (const z of [-0.036, -0.012, 0.012, 0.036]) { S.cone(bone, l([0.034 * s, -0.09, z]), l([0.0, -0.115, z]), 0.0155 * sc, 0.014 * sc, { k: 0.008 * sc, ...o }).cone(bone, l([0, -0.115, z]), l([-0.026 * s, -0.08, z]), 0.014 * sc, 0.0115 * sc, { k: 0.006 * sc, ...o }); }
  S.cone(bone, l([0.0, -0.03, 0.035]), l([-0.03 * s, -0.075, 0.046]), 0.0165 * sc, 0.013 * sc, { k: 0.01 * sc, ...o });
}
function clothGrid(B, fn, nu, nv, wt, o) { const g = { p: [], i: [], uv: [] }; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = fn(i / nu, j / nv, i); g.p.push(...p); g.uv.push(i / nu * 0.0, j / nv * 0.9); } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i; g.i.push(a, a + 1, a + nu + 2, a, a + nu + 2, a + nu + 1); } for (let i = 0; i < g.uv.length; i += 2) { const k = i / 2; g.uv[i] = ((k % (nu + 1)) / nu) * 1.3; } calcN(g); B.add('wing', g, (x, y, z, k) => wt(floor(k / (nu + 1)) / nv), { fx: [0, 0, 0.92, 0], ...o }); }

/** skeleton of an armoured man, 2.1 m tall; the left arm holds a shield unless arm says 'fk' */
const knightRig = (arm = 'shield', scale = 1, extra = []) => {
  const rig = new Rig([['pelvis', null, [0, 1.05, 0]], ['spine', 'pelvis', [0, 1.18, 0]], ['chest', 'spine', [0, 1.36, 0]], ['neck', 'chest', [0, 1.66, 0.01]], ['head', 'neck', [0, 1.74, 0.03]], ...armDefs([0.24, 1.555, 0], 0.62, 0.31, 0.285, 0, 0.07), ...legDefs([0.12, 1.01, 0], 0.46, 0.45, 0.012),
    ['cape0', 'chest', [0, 1.56, -0.19]], ['cape1', 'cape0', [0, 1.18, -0.25]], ['cape2', 'cape1', [0, 0.8, -0.27]], ['tab0', 'pelvis', [0, 1.04, 0.17]], ['tab1', 'tab0', [0, 0.78, 0.18]], ...extra], scale);
  for (const [s, L] of [[1, 'L'], [-1, 'R']]) { rig.legs.push({ id: L, bones: ['thigh' + L, 'shin' + L, 'foot' + L], pole: [0, 0, 1], pivot: [0.13 * s, 0, 0.07], yaw: 0.22 * s }); rig.arms.push({ id: L, bones: ['arm' + L, 'fore' + L, 'hand' + L], pole: [0.4 * s, -0.4, -0.8], mode: s > 0 ? arm : 'weapon' }); }
  return rig.finish();
};
const knightMoves = () => {
  const base = { pos: [0, -0.06, 0], pelvis: [0.05, -0.22], spine: [0.05, 0.06], chest: [0.06, 0.02], neck: [0.08], head: [0.0, 0.14], footL: [0.07, 0, 0.17], footR: [-0.05, 0, -0.17], armR: [-0.3, -0.72, 0.36], dirR: [0.12, 0.42, 0.9], armL: [0.12, -0.42, 0.55], dirL: [0.22, 0.05, 1], elL: [0.3, 0.1, 0], cape0: [0.03] };
  const clips = {
    attack1: [[0.34, { pos: [0, -0.1, -0.1], pelvis: [-0.02, -0.4], chest: [-0.12, -0.5, -0.06], head: [0.05, 0.75], armR: [-0.42, 0.62, -0.12], dirR: [0.15, 0.55, -0.82], armL: [-0.05, -0.3, 0.62], dirL: [0.75, 0, 0.8], footR: [-0.08, 0, -0.27], heat: [0.9, 0.3] }], [0.43, { pos: [0, -0.1, -0.13], pelvis: [-0.02, -0.46], chest: [-0.15, -0.58, -0.08], head: [0.05, 0.85], armR: [-0.42, 0.66, -0.2], dirR: [0.2, 0.4, -0.9], armL: [-0.05, -0.3, 0.62], dirL: [0.75, 0, 0.8], footR: [-0.08, 0, -0.28], heat: [1.2, 0.5] }, 'lin'], [0.505, { pos: [0, -0.17, 0.2], pelvis: [0.18, 0.22], chest: [0.25, 0.3], head: [-0.2, -0.35], armR: [0.02, -0.05, 0.96], dirR: [0.25, 0.1, 1], armL: [0.4, -0.55, 0.2], dirL: [0.9, 0, 0.5], footR: [-0.08, 0, 0.3], footL: [0.08, 0, 0.05], heat: [1.2, 0.6] }, 'in'], [0.6, { pos: [0, -0.2, 0.22], pelvis: [0.22, 0.38], chest: [0.32, 0.45], head: [-0.25, -0.6], armR: [0.48, -0.62, 0.55], dirR: [0.75, -0.55, 0.45], armL: [0.45, -0.6, 0.1], dirL: [0.9, 0, 0.4], footR: [-0.08, 0, 0.32], footL: [0.08, 0, 0.02], heat: [0.5] }, 'out'], [0.76, { pos: [0, -0.18, 0.18], pelvis: [0.2, 0.34], chest: [0.28, 0.4], head: [-0.2, -0.55], armR: [0.45, -0.68, 0.48], dirR: [0.7, -0.6, 0.45], armL: [0.45, -0.6, 0.1], dirL: [0.9, 0, 0.4], footR: [-0.08, 0, 0.3], footL: [0.08, 0, 0.02] }], [1, {}]],
    attack2: [[0.34, { pos: [0, -0.12, -0.08], pelvis: [0, 0.3], chest: [0.02, 0.6], head: [0, -0.75], armR: [0.72, -0.05, 0.42], dirR: [0.75, 0.25, -0.62], armL: [0.35, -0.6, 0.15], dirL: [0.95, 0, 0.3], heat: [0.9, 0.3] }], [0.43, { pos: [0, -0.13, -0.1], pelvis: [0, 0.36], chest: [0.02, 0.68], head: [0, -0.85], armR: [0.74, -0.03, 0.38], dirR: [0.7, 0.2, -0.7], armL: [0.35, -0.6, 0.12], dirL: [0.95, 0, 0.3], heat: [1.2, 0.5] }, 'lin'], [0.5, { pos: [0, -0.16, 0.12], pelvis: [0.08, -0.1], chest: [0.12, -0.05], head: [-0.05, 0.1], armR: [0.0, -0.12, 0.96], dirR: [0.3, 0.02, 1], armL: [0.3, -0.5, 0.3], dirL: [0.9, 0, 0.5], footL: [0.09, 0, 0.32], heat: [1.2, 0.6] }, 'in'], [0.58, { pos: [0, -0.16, 0.14], pelvis: [0.08, -0.35], chest: [0.12, -0.5], head: [-0.05, 0.75], armR: [-0.85, -0.12, 0.3], dirR: [-0.95, 0.05, -0.1], armL: [0.2, -0.45, 0.45], dirL: [0.7, 0, 0.7], footL: [0.09, 0, 0.32], heat: [0.5] }, 'out'], [0.75, { pos: [0, -0.15, 0.12], pelvis: [0.08, -0.35], chest: [0.1, -0.5], head: [-0.05, 0.75], armR: [-0.85, -0.2, 0.2], dirR: [-0.9, 0.05, -0.3], armL: [0.2, -0.45, 0.45], dirL: [0.7, 0, 0.7], footL: [0.09, 0, 0.32] }], [1, {}]],
    slam: [[0.3, { pos: [0, -0.06, -0.1], pelvis: [-0.1, -0.1], chest: [-0.3], head: [0.15, 0.1], armR: [-0.12, 0.92, -0.1], dirR: [0.05, 0.5, -0.85], armL: [0.25, 0.35, 0.65], dirL: [0.2, 0.5, 0.8], heat: [1.2, 0.8] }], [0.42, { pos: [0, 0.0, -0.12], pelvis: [-0.14, -0.1], chest: [-0.36], head: [0.2, 0.1], armR: [-0.1, 0.93, -0.2], dirR: [0.05, 0.2, -1], armL: [0.25, 0.4, 0.6], dirL: [0.2, 0.5, 0.8], heat: [1.6, 1.2], toeR: [0.4], footR: [-0.05, 0.02, -0.17] }], [0.5, { pos: [0, -0.4, 0.25], pelvis: [0.4, 0], chest: [0.45], head: [-0.5], armR: [0.12, -0.42, 0.82], dirR: [0.02, -0.32, 1], armL: [0.45, -0.6, 0.1], dirL: [0.8, 0, 0.5], footL: [0.1, 0, 0.42], footR: [-0.08, 0, -0.3], toeR: [0.6], heat: [1.8, 1.4] }, 'in'], [0.72, { pos: [0, -0.42, 0.25], pelvis: [0.42, 0], chest: [0.45], head: [-0.45], armR: [0.12, -0.46, 0.8], dirR: [0.02, -0.34, 1], armL: [0.45, -0.6, 0.1], dirL: [0.8, 0, 0.5], footL: [0.1, 0, 0.42], footR: [-0.08, 0, -0.3], toeR: [0.6], heat: [0.8, 0.4] }], [1, {}]],
    block: [[0.18, { pos: [0, -0.16, 0], pelvis: [0.12, -0.35], chest: [0.12, -0.12], head: [0, 0.4], armL: [-0.22, -0.02, 0.78], dirL: [0.12, 0.0, 1], armR: [-0.4, -0.55, -0.2], dirR: [0.0, 0.35, 0.9], footL: [0.08, 0, 0.26], footR: [-0.08, 0, -0.26], heat: [0.35] }, 'out'], [0.85, { pos: [0, -0.17, 0], pelvis: [0.12, -0.35], chest: [0.13, -0.12], head: [0, 0.4], armL: [-0.22, 0.0, 0.76], dirL: [0.12, 0.0, 1], armR: [-0.4, -0.55, -0.2], dirR: [0.0, 0.35, 0.9], footL: [0.08, 0, 0.26], footR: [-0.08, 0, -0.26], heat: [0.35] }], [1, {}]],
    charge: [[0.4, { pos: [0, -0.22, -0.15], pelvis: [0.15, -0.4], chest: [0.15, -0.2], head: [-0.1, 0.5], armL: [-0.15, -0.1, 0.6], dirL: [0.1, 0, 1], armR: [-0.55, -0.4, -0.5], dirR: [-0.1, -0.1, 1], footL: [0.08, 0, 0.2], footR: [-0.08, 0, -0.35], toeR: [0.4], heat: [1.2, 0.6] }], [0.5, { pos: [0, -0.16, 0.18], pelvis: [0.32, -0.25], chest: [0.2, -0.3], head: [-0.4, 0.5], armL: [-0.2, 0.05, 0.92], dirL: [0.1, 0.1, 1], armR: [-0.55, -0.4, -0.5], dirR: [-0.1, -0.1, 1], heat: [1.2, 0.8] }, 'in'], [0.86, { pos: [0, -0.16, 0.18], pelvis: [0.32, -0.25], chest: [0.2, -0.3], head: [-0.4, 0.5], armL: [-0.2, 0.05, 0.9], dirL: [0.1, 0.1, 1], armR: [-0.55, -0.4, -0.5], dirR: [-0.1, -0.1, 1], heat: [1, 0.6] }], [1, {}]],
    cast: [[0.3, { chest: [-0.15, -0.2], head: [-0.1, 0.3], armR: [-0.1, 0.35, 0.65], dirR: [0.0, 1, 0.1], armL: [0.3, -0.6, 0.2], dirL: [0.8, 0, 0.5], heat: [1.4, 1.2] }], [0.43, { pos: [0, -0.06, -0.08], chest: [-0.2, -0.4], head: [-0.05, 0.6], armR: [-0.45, 0.6, -0.1], dirR: [0, 0.85, -0.5], armL: [0.3, -0.6, 0.2], dirL: [0.8, 0, 0.5], heat: [1.8, 1.6] }], [0.5, { pos: [0, -0.12, 0.14], pelvis: [0.12, 0], chest: [0.2, 0.3], head: [-0.2, -0.2], armR: [0.02, 0.05, 0.97], dirR: [0.05, 0.12, 1], armL: [0.4, -0.6, 0.0], dirL: [0.9, 0, 0.4], heat: [1.6, 1.2] }, 'in'], [0.72, { pos: [0, -0.12, 0.14], pelvis: [0.12, 0], chest: [0.2, 0.3], head: [-0.2, -0.2], armR: [0.02, 0.02, 0.97], dirR: [0.05, 0.05, 1], armL: [0.4, -0.6, 0.0], dirL: [0.9, 0, 0.4], heat: [0.6] }], [1, {}]],
    roar: [[0.25, { chest: [0.2], head: [0.2], armR: [0.1, -0.35, 0.5], dirR: [0.7, 0.6, 0.3], heat: [0.6] }], [0.45, { pos: [0, -0.04, 0], chest: [-0.28], neck: [-0.15], head: [-0.4], armR: [-0.55, 0.65, 0.1], dirR: [-0.3, 0.95, -0.1], armL: [0.75, -0.2, 0.25], dirL: [0.85, 0.1, 0.5], elL: [0, 0, 0], heat: [1.5, 1.2] }, 'out'], [0.8, { pos: [0, -0.04, 0], chest: [-0.3], neck: [-0.15], head: [-0.45], armR: [-0.55, 0.68, 0.05], dirR: [-0.3, 0.95, -0.1], armL: [0.75, -0.18, 0.2], dirL: [0.85, 0.1, 0.5], elL: [0, 0, 0], heat: [1.5, 1.2] }], [1, {}]],
    hit: [[0.22, { pos: [0, -0.1, -0.1], pelvis: [-0.12, -0.2], chest: [-0.2, 0.25, 0.1], head: [-0.25, 0.3], armR: [-0.5, -0.5, 0.2], armL: [0.3, -0.35, 0.5] }, 'out'], [1, {}]],
    stagger: [[0.14, { pos: [0, -0.1, -0.2], pelvis: [-0.25, 0.1], chest: [-0.35, 0.2], head: [-0.4], armR: [-0.7, -0.1, 0.0], dirR: [-0.5, 0.6, 0.3], armL: [0.75, -0.1, 0.2], dirL: [0.9, 0.2, 0.2], footR: [-0.1, 0, -0.42] }, 'out'], [0.42, { pos: [0, -0.4, -0.12], pelvis: [0.35, 0], chest: [0.4, -0.1], head: [0.4, 0.1], armR: [-0.2, -0.75, 0.45], dirR: [-0.1, -0.35, 0.9], armL: [0.3, -0.75, 0.3], dirL: [0.7, 0, 0.6], footL: [0.09, 0, 0.2], footR: [-0.09, 0.0, -0.4], toeR: [0.8] }], [0.78, { pos: [0, -0.42, -0.12], pelvis: [0.35, 0], chest: [0.45, 0.1], head: [0.35, -0.1], armR: [-0.2, -0.75, 0.45], dirR: [-0.1, -0.35, 0.9], armL: [0.3, -0.75, 0.3], dirL: [0.7, 0, 0.6], footL: [0.09, 0, 0.2], footR: [-0.09, 0.0, -0.4], toeR: [0.8] }], [1, {}]],
    spawn: [[0.001, { pos: [0, -0.52, 0], pelvis: [0.4], chest: [0.55], head: [0.6], armR: [0.1, -0.5, 0.65], dirR: [0, -0.9, 0.2], armL: [0.25, -0.7, 0.4], dirL: [0.3, 0, 1], footL: [0.08, 0, 0.25], footR: [-0.08, 0, -0.42], toeR: [0.9], heat: [2, 1] }], [0.4, { pos: [0, -0.52, 0], pelvis: [0.4], chest: [0.55], head: [0.55], armR: [0.1, -0.5, 0.65], dirR: [0, -0.9, 0.2], armL: [0.25, -0.7, 0.4], dirL: [0.3, 0, 1], footL: [0.08, 0, 0.25], footR: [-0.08, 0, -0.42], toeR: [0.9], heat: [2, 1] }], [0.72, { pos: [0, -0.05, 0], chest: [-0.15], head: [-0.2], armR: [-0.6, -0.3, 0.5], dirR: [-0.3, 0.7, 0.6], armL: [0.5, -0.4, 0.4], heat: [1.2, 0.8] }], [1, {}]],
    die: [[0.15, { pos: [0, -0.1, -0.12], pelvis: [-0.2], chest: [-0.35], head: [-0.4], armR: [-0.7, 0.1, 0.1], dirR: [-0.6, 0.6, 0.2], armL: [0.8, -0.1, 0.1], dirL: [0.95, 0.1, 0.2], heat: [1.3, 0.4] }, 'out'], [0.42, { pos: [0, -0.56, -0.05], pelvis: [0.1], chest: [0.35], head: [0.5], armR: [-0.35, -0.85, 0.2], dirR: [-0.3, -0.1, 0.9], armL: [0.4, -0.85, 0.1], dirL: [0.9, 0, 0.4], footL: [0.05, 0.03, -0.42], footR: [-0.05, 0.03, -0.46], toe2: [1.2], heat: [0.5, -0.3] }, 'in'], [0.55, { pos: [0, -0.56, 0], pelvis: [0.2], chest: [0.4], head: [0.55], armR: [-0.35, -0.85, 0.2], dirR: [-0.3, -0.1, 0.9], armL: [0.4, -0.85, 0.1], dirL: [0.9, 0, 0.4], footL: [0.05, 0.03, -0.42], footR: [-0.05, 0.03, -0.46], toe2: [1.3], heat: [0.3, -0.4] }], [0.75, { pos: [0, -0.86, 0.32], pelvis: [1.42, 0, 0.05], chest: [0.05], head: [-0.15, 0.6], armR: [-0.55, 0.55, 0.2], dirR: [-0.1, 0.95, 0.05], armL: [0.75, 0.2, 0.05], dirL: [0.1, 0.1, 1], footL: [0.08, 0.05, -0.78], footR: [-0.1, 0.05, -0.8], toe2: [1.55, 0.2], cape0: [-0.1], heat: [0, -0.8] }, 'in'], [1, { pos: [0, -0.87, 0.32], pelvis: [1.45, 0, 0.05], chest: [0.05], head: [-0.05, 0.75], armR: [-0.55, 0.55, 0.2], dirR: [-0.1, 0.95, 0.05], armL: [0.75, 0.2, 0.05], dirL: [0.1, 0.1, 1], footL: [0.08, 0.05, -0.78], footR: [-0.1, 0.05, -0.8], toe2: [1.55, 0.2], cape0: [-0.1], heat: [0, -1] }]],
  }; clips.charge.free = clips.block.free = 1; clips.attack1.free = clips.attack2.free = clips.hit.free = 0.7;
  const loco = (P, st) => {
    const g = bipedGait(P, st, { S: 1, weapon: true, shield: true, stride: 0.82, arm: 0.16, lean: 0.06 }), t = st.t, v = min(1, st.speed / 5);
    P.add('cape0', v * 0.3 + 0.03 * sin(t * 1.4) + g.mv * 0.04 * cos(g.a * 2), 0, st.turn * -0.04); P.add('cape1', v * 0.28 + 0.05 * sin(t * 1.4 - 0.9) + g.mv * 0.07 * cos(g.a * 2 - 1), 0, st.turn * -0.05); P.add('cape2', v * 0.2 + 0.07 * sin(t * 1.4 - 1.8) + g.mv * 0.1 * cos(g.a * 2 - 2), st.turn * -0.08);
    P.add('tab0', -0.1 - g.mv * 0.22 - v * 0.1 + g.mv * 0.1 * cos(g.a * 2), 0, 0); P.add('tab1', 0.1 + g.mv * 0.12 * cos(g.a * 2 - 0.8) + 0.02 * sin(t * 1.8)); P.add('dirR', 0.02 * sin(t * 1.1), 0.03 * sin(t * 1.7), 0);
  };
  return { base, clips, loco };
};
/** a man in full plate with a horned helm, everything but weapons and cloth; the palette sets metal, glow and horn */
function knightBody(rig, { IRON, IRON2, GLOW, HORN }) {
  const B = new Builder(rig), p = (n) => rig.p(n), S = new Sculpt(rig, { k: 0.03, soft: 0.03, ao: 0.07 });
  // charred body inside the armour: seams glow at every joint
  S.style([0.045, 0.03, 0.028], [0.95, 0, 0.75, 0]);
  S.ell('pelvis', [0, 1.03, 0], [0.15, 0.11, 0.115]).ell('spine', [0, 1.2, 0], [0.135, 0.13, 0.1]).ell('chest', [0, 1.43, 0], [0.18, 0.19, 0.125]).cone('neck', [0, 1.56, 0], [0, 1.76, 0.02], 0.075, 0.062).cone('clavL', [0.05, 1.555, 0], [0.22, 1.555, 0], 0.07, 0.07, { mir: true });
  S.cone('armL', p('armL'), p('foreL'), 0.064, 0.05, { mir: true }).cone('foreL', p('foreL'), p('handL'), 0.052, 0.034, { mir: true }).cone('thighL', p('thighL'), p('shinL'), 0.092, 0.062, { mir: true }).cone('shinL', p('shinL'), p('footL'), 0.062, 0.044, { mir: true }).cone('footL', p('footL'), add3(p('footL'), [0, -0.045, 0.09]), 0.048, 0.04, { mir: true });
  const S2 = new Sculpt(rig, { k: 0.02, soft: 0.02, ao: 0.03 }); S2.style([0.1, 0.085, 0.08], [0.05, 0, 0.45, 0.8]); fist(S2, B, rig, 'handR', 1.05); fist(S2, B, rig, 'handL', 1.05);
  B.body('flesh', S.mesh(0.062)); B.body('metal', S2.mesh(0.0225));
  // great helm, sculpted
  const H = new Sculpt(rig, { k: 0.014, soft: 0.03, noise: 0.0012, nf: 30, ao: 0.05 }); H.style(IRON.col, IRON.fx);
  H.ell('head', [0, 1.87, 0.02], [0.108, 0.138, 0.135], { k: 0.01 }).cone('head', [0, 1.75, 0.025], [0, 1.88, 0.02], 0.098, 0.106).cone('head', [0, 1.74, 0.135], [0, 1.9, 0.145], 0.026, 0.02, { k: 0.05 }).cone('head', [0, 1.9, 0.15], [0, 2.02, 0.02], 0.014, 0.016, { k: 0.012 }).cone('head', [0, 2.02, 0.02], [0, 1.92, -0.12], 0.016, 0.012, { k: 0.012 });
  H.cone('head', [0.012, 1.893, 0.152], [0.1, 1.915, 0.075], 0.0125, 0.012, { mir: true, k: 0.008 }).cone('head', [0.012, 1.838, 0.155], [0.098, 1.845, 0.08], 0.01, 0.01, { mir: true, k: 0.008 }).cone('head', [0.0, 1.715, 0.115], [0.095, 1.735, 0.03], 0.013, 0.012, { mir: true, k: 0.01 });
  H.ell(null, [0.05, 1.866, 0.15], [0.05, 0.0105, 0.05], { cut: true, rot: [0, 0.62, 0.17], k: 0.005, mir: true, paint: true, soft: 0.012, col: [0.05, 0, 0], fx: [0, 0.0, 0.8, 0] }); for (let i = 0; i < 3; i++) H.ell(null, [0.027 + i * 0.02, 1.785 + i * 0.004, 0.14 - i * 0.012], [0.0055, 0.032 - i * 0.004, 0.03], { cut: true, k: 0.004, mir: true, paint: true, soft: 0.01, col: [0.03, 0, 0], fx: [0, 0.02, 0.8, 0] });
  B.body('metal', H.mesh(0.018));
  B.add('metal', sweep([[0.014, 1.858, 0.151], [0.05, 1.866, 0.134], [0.09, 1.879, 0.094]], [[0.005, 0.004], [0.005, 0.0075], [0.002, 0.002]], { rings: 4, seg: 5, up: [0, 0, 1] }), 'head', { ...GLOW, fx: [0, 1.3, 0.4, 0], mir: true });
  B.add('flesh', sweep([[0.085, 1.94, 0.03], [0.15, 1.965, 0.045], [0.205, 2.02, 0.06], [0.215, 2.1, 0.1], [0.19, 2.165, 0.15]], [0.031, 0.027, 0.021, 0.013, 0.001], { rings: 14, seg: 7, ridge: 0.12, ridges: 7 }), 'head', { ...HORN, mir: true });
  // cuirass + fauld + gorget
  B.add('metal', band({ prof: [[1.12, 0.165], [1.22, 0.178], [1.36, 0.222], [1.5, 0.226], [1.595, 0.165], [1.64, 0.115]], sx: 1.0, sz: 0.76, nu: 22, nv: 6, keel: 0.09, edge: -0.02 }), (x, y) => [['chest', smoothstep(1.12, 1.3, y) + 0.15], ['spine', 1 - smoothstep(1.12, 1.3, y)]], { ...IRON });
  for (let i = 0; i < 3; i++) B.add('metal', band({ prof: [[1.0 - i * 0.062, 0.196 + i * 0.016], [1.05 - i * 0.062, 0.18 + i * 0.016], [1.1 - i * 0.05, 0.168 + i * 0.013]], sz: 0.8, nu: 20, nv: 2, edge: -0.018 }), i < 1 ? [['spine', 0.5], ['pelvis', 0.5]] : 'pelvis', IRON2);
  B.add('metal', band({ prof: [[1.6, 0.15], [1.65, 0.112], [1.72, 0.108], [1.745, 0.122]], sz: 0.95, nu: 18, nv: 3 }), [['chest', 0.7], ['neck', 0.3]], IRON2);
  B.add('metal', sweep([[0.05, 1.47, 0.176], [0.022, 1.4, 0.196], [0.045, 1.33, 0.182], [0.012, 1.24, 0.156]], [[0.006, 0.004], [0.009, 0.005], [0.007, 0.004], [0.002, 0.002]], { rings: 8, seg: 5 }), 'chest', { ...GLOW, mir: true });
  // pauldrons, arm and leg harness (authored in each bone's neutral frame)
  for (let i = 0; i < 3; i++) B.add('metal', band({ c: [0.02, 0, 0], prof: [[-0.155 + i * 0.055, 0.112 - i * 0.004 + 0.012], [-0.09 + i * 0.05, 0.118 - i * 0.008], [-0.02 + i * 0.045, 0.098 - i * 0.016], [0.05 + i * 0.02, 0.052 - i * 0.02], ...(i === 2 ? [[0.105, 0.003]] : [])], a0: -0.75, a1: PI + 0.75, sx: 1.1, sz: 1.05, nu: 10, nv: 3, edge: -0.012 }), 'armL', { ...(i % 2 ? IRON2 : IRON), local: true, mir: true });
  B.add('flesh', sweep([[0.075, 0.03, 0.0], [0.125, 0.09, 0], [0.145, 0.19, -0.02]], [0.026, 0.018, 0.001], { rings: 6, seg: 7 }), 'armL', { ...HORN, local: true, mir: true }); B.add('flesh', sweep([[0.1, -0.02, 0.05], [0.155, 0.02, 0.07], [0.185, 0.09, 0.07]], [0.018, 0.012, 0.001], { rings: 5, seg: 6 }), 'armL', { ...HORN, local: true, mir: true });
  B.add('metal', band({ prof: [[-0.27, 0.06], [-0.2, 0.066], [-0.13, 0.072]], nu: 11, nv: 2 }), 'armL', { ...IRON2, local: true, mir: true });
  B.add('metal', plate((u, v) => { const a = lerp(-1.9, 1.9, u), b = lerp(-1.1, 1.1, v), r = 0.066 + 0.03 * Math.pow(max(0, cos(a) * cos(b)), 6); return [sin(a) * cos(b) * r, sin(b) * 0.07, -cos(a) * cos(b) * r].map((q, i) => (i === 0 ? -q : q)); }, 7, 3), 'foreL', { ...IRON, local: true, mir: true });
  B.add('metal', band({ prof: [[-0.285, 0.056], [-0.25, 0.048], [-0.14, 0.063], [-0.055, 0.07]], nu: 11, nv: 3 }), 'foreL', { ...IRON, local: true, mir: true });
  B.add('metal', band({ prof: [[-0.33, 0.1], [-0.2, 0.108], [-0.09, 0.112]], a0: -1.5, a1: 2.0, nu: 10, nv: 3, edge: 0.02 }), 'thighL', { ...IRON, local: true, mir: true });
  B.add('metal', band({ c: [0.03, 0, 0.0], prof: [[-0.17, 0.158], [-0.07, 0.15], [0.02, 0.138]], a0: -0.15, a1: 1.9, sz: 1, nu: 8, nv: 3, edge: -0.05 }), [['thighL', 0.55], ['pelvis', 0.45]], { ...IRON2, local: true, mir: true });
  B.add('metal', plate((u, v) => { const a = lerp(-1.7, 1.7, u), b = lerp(-1.1, 1.1, v), r = 0.082 + 0.035 * Math.pow(max(0, cos(a) * cos(b)), 6); return [sin(a) * cos(b) * r, sin(b) * 0.09, cos(a) * cos(b) * r]; }, 8, 4), 'shinL', { ...IRON, local: true, mir: true });
  B.add('metal', band({ prof: [[-0.42, 0.072], [-0.36, 0.06], [-0.2, 0.076], [-0.07, 0.08]], nu: 11, nv: 4, keel: 0.18 }), 'shinL', { ...IRON, local: true, mir: true });
  for (let i = 0; i < 3; i++) B.add('metal', plate((u, v) => { const a = lerp(-PI / 2 - 0.25, PI / 2 + 0.25, u), z = lerp(-0.075, 0.07, v) + i * 0.066, w = i === 2 ? lerp(1, 0.25, v * v) : 1; return [-sin(a) * 0.058 * w, -0.085 + cos(a) * (0.075 - i * 0.02) * (i === 2 ? lerp(1, 0.4, v) : 1), z]; }, 8, 2, { lip: 0.004 }), 'footL', { ...(i % 2 ? IRON2 : IRON), local: true, mir: true });
  return B;
}
function knightCloth(B, dye) {
  const tear = (i, s) => 0.86 + 0.14 * noise3(i * 1.7, s, 3) - (i % 3 === 1 ? 0.1 : 0);
  clothGrid(B, (u, v, i) => { const x = u * 2 - 1, k = v * tear(i, 2); return [x * lerp(0.2, 0.36, Math.pow(k, 0.7)), 1.6 - k * 1.24 - 0.03 * (1 - x * x) * (1 - k), -0.155 - 0.12 * smoothstep(0, 0.35, k) + 0.07 * x * x * (1 - k * 0.6) + 0.028 * sin(x * 9 + k * 2) * smoothstep(0.05, 0.5, k)]; }, 14, 10, (v) => { const f = v * 2.6; return f < 0.6 ? [['chest', 0.6 - f], ['cape0', 0.4 + f]] : f < 1.6 ? [['cape0', 1.6 - f], ['cape1', f - 0.6]] : [['cape1', max(0, 2.6 - f)], ['cape2', f - 1.6]]; }, { col: dye, shade: (x, y) => 0.35 + 0.75 * smoothstep(0.35, 1.3, y) });
  clothGrid(B, (u, v, i) => { const x = u * 2 - 1, k = v * tear(i, 9); return [x * lerp(0.1, 0.13, k), 1.03 - k * 0.52, 0.185 + 0.02 * k + 0.012 * sin(x * 6)]; }, 6, 6, (v) => (v < 0.4 ? [['tab0', 1]] : [['tab0', 1.4 - v * 1.4], ['tab1', v]]), { col: dye, shade: (x, y) => 0.4 + 0.7 * smoothstep(0.5, 0.95, y) });
}
BUILD.emberknight = () => {
  const rig = knightRig(), B = knightBody(rig, { IRON, IRON2, GLOW, HORN });
  // tower shield
  const sh = (u, v) => { const x = u * 2 - 1, w = 0.33 * lerp(0.72, 1, smoothstep(0, 0.45, v)), y = lerp(-0.68, 0.52, v) - 0.17 * (1 - abs(x)) * (1 - v) ** 3 + 0.1 * (1 - x * x) * v ** 3; return [x * w, y, 0.13 - 0.15 * x * x + 0.018 * Math.pow(1 - abs(x), 6)]; };
  B.add('metal', plate(sh, 8, 11, { th: 0.03, lip: 0.016 }), 'handL', { col: [0.13, 0.11, 0.105], fx: [0.13, 0, 0.42, 0.8], wear: 0.7, vary: 0.35, local: true });
  const on = (u, v, o = 0.008) => add3(sh(u, v), [0, 0, 1], o); for (const s of [0, 1]) for (const P of [[[0.5, 0.93], [0.5, 0.8], [0.5, 0.66]], [[0.5, 0.46], [0.5, 0.3], [0.5, 0.1]], [[0.6, 0.6], [0.74, 0.68], [0.8, 0.82]], [[0.6, 0.5], [0.76, 0.42], [0.72, 0.22]]]) { if (s && P[0][0] === 0.5) continue; B.add('metal', sweep(P.map(([u, v]) => on(s ? 1 - u : u, v)), [[0.012, 0.006], [0.008, 0.005], [0.002, 0.002]], { rings: 6, seg: 5, up: [0, 0, 1] }), 'handL', { ...GLOW, local: true }); }
  B.add('metal', plate((u, v) => { const a = u * PI * 2, r = 0.115 * (1 - v); return [cos(a) * r, 0.05 + sin(a) * r, 0.14 + 0.075 * sqrt(max(0, 1 - (1 - v) ** 2)) - 0.02 * (1 - v)]; }, 14, 4, { closed: true, lip: 0.008 }), 'handL', { ...IRON, local: true });
  for (const [x, y] of [[0, 1], [0.95, -0.45], [-0.95, -0.45]]) B.add('flesh', sweep([[x * 0.055, 0.05 + y * 0.055, 0.18], [x * 0.09, 0.05 + y * 0.09, 0.225], [x * 0.09, 0.05 + y * 0.1, 0.3]], [0.02, 0.014, 0.001], { rings: 5, seg: 6, up: [0.3, 0.1, 0] }), 'handL', { ...HORN, local: true });
  B.add('metal', blob([0, 0.05, 0.208], [0.03, 0.03, 0.014], 8), 'handL', { ...GLOW, local: true });
  flamberge(B, 'handR', 1.12, 0.043, 0.0125, { flames: 8, fs: 0.3 });
  // burnt cape and tabard
  knightCloth(B, [0.14, 0.023, 0.016]);
  for (const [x, y, z, s] of [[0, 2.0, -0.03, 0.2], [0.03, 1.97, -0.08, 0.24], [-0.03, 1.94, -0.11, 0.24], [0, 1.86, -0.13, 0.24]]) B.flame('head', [x, y, z], s);
  const { base, clips, loco } = knightMoves();
  return finishDef(rig, B, base, clips, loco, { height: 2.1, radius: 0.5, bound: 2.4, muzzle: ['handR', [0, -0.07, 1.15]], maps: { flesh: 'basalt', metal: 'darkmetal', wing: 'cloth' }, scl: { flesh: 1.6, metal: 1.5 }, cs: 1.05, wind: 0.012 });
};

/* =============================================================== HELLHOUND ================================================================= */
const houndTail = [[0, 1.0, -0.8], [0, 0.98, -0.98], [0, 0.92, -1.16], [0, 0.88, -1.34], [0, 0.88, -1.52]];
/** skeleton of a big four-legged beast */
const houndRig = ({ extra = [], at = {}, scale = 1 } = {}) => { // extra: more bones, at: moved bones
  const T = houndTail;
  const rig = new Rig([...[['pelvis', null, [0, 0.98, -0.55]], ['spine', 'pelvis', [0, 1.0, -0.22]], ['chest', 'spine', [0, 0.98, 0.14]], ['neck', 'chest', [0, 1.08, 0.46]], ['neck2', 'neck', [0, 1.2, 0.66]], ['head', 'neck2', [0, 1.31, 0.84]], ['jaw', 'head', [0, 1.262, 0.89]],
    ...[[1, 'L'], [-1, 'R']].flatMap(([s, L]) => [['scap' + L, 'chest', [0.12 * s, 1.06, 0.22]], ['fa' + L, 'scap' + L, [0.17 * s, 0.84, 0.42]], ['fb' + L, 'fa' + L, [0.19 * s, 0.6, 0.22]], ['fc' + L, 'fb' + L, [0.185 * s, 0.25, 0.27]], ['ha' + L, 'pelvis', [0.13 * s, 0.93, -0.58]], ['hb' + L, 'ha' + L, [0.18 * s, 0.62, -0.38]], ['hc' + L, 'hb' + L, [0.175 * s, 0.36, -0.76]], ['ear' + L, 'head', [0.055 * s, 1.385, 0.83]]]),
    ...T.slice(0, 5).map((t, i) => ['tail' + i, i ? 'tail' + (i - 1) : 'pelvis', t])].map((b) => (at[b[0]] ? [b[0], b[1], at[b[0]]] : b)), ...extra], scale);
  for (const [s, L] of [[1, 'L'], [-1, 'R']]) { rig.legs.push({ id: 'F' + L, bones: ['fa' + L, 'fb' + L, 'fc' + L], pole: [0.15 * s, 0, -1], pivot: [0.185 * s, 0, 0.32] }, { id: 'H' + L, bones: ['ha' + L, 'hb' + L, 'hc' + L], pole: [0.25 * s, 0, 1], pivot: [0.175 * s, 0, -0.67] }); }
  return rig.finish();
};
const houndMoves = () => {
  const base = { pos: [0, -0.09, 0], neck: [0.42], neck2: [0.12], head: [-0.42], jaw: [0.2], tail0: [-0.2], tail1: [-0.1], tail2: [0.05], tail3: [0.12], tail4: [0.15], footF2: [0.05, 0, 0.02], footH2: [0.05, 0, -0.05], ear2: [-0.35, 0, -0.35] };
  const tuck = { footF2: [0, 0.42, 0.42], toeF2: [0.9], footH2: [0, 0.3, -0.55], toeH2: [1.0] };
  const clips = {
    attack1: [[0.3, { pos: [0, -0.24, -0.22], pelvis: [-0.12], chest: [0.05], neck: [0.25], neck2: [0.1], head: [-0.3], jaw: [0.3], footF2: [0.03, 0, 0.12], footH2: [0.03, 0, 0.12], ear2: [-0.5], tail0: [0.2], heat: [0.9, 0.4] }], [0.41, { pos: [0, -0.28, -0.3], pelvis: [-0.16], chest: [0.06], neck: [0.3], neck2: [0.1], head: [-0.35], jaw: [0.35], footF2: [0.03, 0, 0.1], footH2: [0.03, 0, 0.14], ear2: [-0.6], tail0: [0.3], heat: [1.3, 0.7] }, 'lin'], [0.47, { pos: [0, 0.12, 0.25], pelvis: [-0.38], spine: [0.1], chest: [0.05], neck: [0.05], neck2: [0], head: [-0.05], jaw: [0.95], footF2: [0, 0.4, 0.55], toeF2: [0.7], footH2: [0, 0.02, -0.12], toeH2: [0.7], ear2: [-0.6], tail0: [-0.3], heat: [1.3, 0.8] }, 'in'], [0.52, { pos: [0, 0.14, 0.55], pelvis: [-0.15], spine: [0.05], chest: [0.1], neck: [0.1], neck2: [0.1], head: [0.1], jaw: [0.08], footF2: [0, 0.3, 0.9], toeF2: [0.2], footH2: [0, 0.22, 0.1], toeH2: [1.1], ear2: [-0.6], tail0: [-0.4], heat: [1, 0.6] }, 'out'], [0.64, { pos: [0, -0.16, 0.5], pelvis: [0.12], chest: [0.05], neck: [0.3, 0.25], neck2: [0.15, 0.2], head: [0.1, 0.2, 0.3], jaw: [0.1], footF2: [0.03, 0, 0.62], toeF2: [0], footH2: [0, 0.02, 0.42], toeH2: [0.2], tail0: [-0.3], heat: [0.4] }, 'in'], [0.78, { pos: [0, -0.1, 0.3], pelvis: [0.05], neck: [0.25, -0.2], neck2: [0.1, -0.15], head: [0.05, -0.15, -0.3], jaw: [0.12], footF2: [0.03, 0, 0.35], footH2: [0, 0, 0.25] }], [1, {}]],
    attack2: [[0.38, { pos: [0, 0.0, -0.2], pelvis: [-0.42], chest: [-0.1, -0.15], neck: [0.25], head: [0.2, 0.2], jaw: [0.5], footFR: [-0.12, 0.8, 0.28], toeFR: [-0.3], footFL: [0.04, 0.35, 0.18], toeFL: [0.9], footH2: [0.05, 0, 0.08], heat: [1, 0.5] }], [0.43, { pos: [0, 0.02, -0.22], pelvis: [-0.46], chest: [-0.1, -0.2], neck: [0.25], head: [0.2, 0.2], jaw: [0.6], footFR: [-0.15, 0.85, 0.24], toeFR: [-0.3], footFL: [0.04, 0.35, 0.18], toeFL: [0.9], footH2: [0.05, 0, 0.08], heat: [1.2, 0.6] }, 'lin'], [0.51, { pos: [0, -0.12, 0.2], pelvis: [0.08, 0.1], chest: [0.05, 0.2], neck: [0.2], head: [-0.1, -0.1], jaw: [0.5], footFR: [0.05, 0.12, 0.62], toeFR: [0.1], footFL: [0.05, 0, 0.1], footH2: [0.03, 0, 0.05], heat: [1] }, 'in'], [0.64, { pos: [0, -0.16, 0.2], pelvis: [0.1, 0.12], chest: [0.05, 0.28], neck: [0.2], head: [-0.1, -0.2], jaw: [0.3], footFR: [0.22, 0, 0.35], footFL: [0.05, 0, 0.1], footH2: [0.03, 0, 0.05] }, 'out'], [1, {}]],
    cast: [[0.34, { pos: [0, -0.1, -0.12], neck: [-0.35], neck2: [-0.25], head: [-0.25], jaw: [0.05], chest: [-0.05], ear2: [-0.5], heat: [1.7, 0.9] }], [0.44, { pos: [0, -0.1, -0.16], neck: [-0.42], neck2: [-0.3], head: [-0.2], jaw: [0.2], chest: [-0.06], ear2: [-0.5], heat: [2.1, 1.2] }, 'lin'], [0.5, { pos: [0, -0.14, 0.1], neck: [0.35], neck2: [0.2], head: [-0.4], jaw: [0.95], ear2: [-0.6], footF2: [0.05, 0, 0.1], heat: [1.8, 1] }, 'in'], [0.8, { pos: [0, -0.14, 0.08], neck: [0.35], neck2: [0.2], head: [-0.4], jaw: [0.9], ear2: [-0.6], footF2: [0.05, 0, 0.1], heat: [1.2, 0.6] }], [1, {}]],
    roar: [[0.25, { pos: [0, -0.12, 0], neck: [0.4], head: [0.2], jaw: [0.05], heat: [0.6] }], [0.45, { pos: [0, -0.04, -0.05], pelvis: [0.08], neck: [-0.45], neck2: [-0.35], head: [-0.6], jaw: [0.75], ear2: [-0.7], tail0: [-0.6], heat: [1.5, 1] }, 'out'], [0.82, { pos: [0, -0.04, -0.05], pelvis: [0.08], neck: [-0.48], neck2: [-0.38], head: [-0.6, 0.12], jaw: [0.8], ear2: [-0.7], tail0: [-0.6], heat: [1.5, 1] }], [1, {}]],
    hit: [[0.22, { pos: [0, -0.12, -0.1], chest: [0, 0.15, 0.1], neck: [-0.1, 0.35], neck2: [0, 0.25], head: [0.1, 0.2, 0.3], jaw: [0.6], ear2: [-0.7] }, 'out'], [1, {}]],
    stagger: [[0.15, { pos: [0, -0.1, -0.2], pelvis: [0, 0, 0.12], neck: [-0.3, 0.4], head: [-0.2, 0.2, 0.4], jaw: [0.8], ear2: [-0.8] }, 'out'], [0.42, { pos: [0, -0.42, -0.05], pelvis: [0.08, 0, -0.15], neck: [0.6, -0.1], neck2: [0.2], head: [0.1, 0, -0.3], jaw: [0.4], footF2: [0.12, 0, 0.2], footH2: [0.1, 0, 0.1], ear2: [-0.8], heat: [0, -0.4] }], [0.78, { pos: [0, -0.4, -0.05], pelvis: [0.08, 0, 0.08], neck: [0.55, 0.15], neck2: [0.2], head: [0.1, 0, 0.25], jaw: [0.35], footF2: [0.12, 0, 0.2], footH2: [0.1, 0, 0.1], ear2: [-0.8], heat: [0, -0.3] }], [1, {}]],
    spawn: [[0.001, { pos: [0, -0.5, 0], neck: [0.7], neck2: [0.3], head: [0.3], jaw: [0], footF2: [0.05, 0, 0.3], footH2: [0.06, 0, 0.22], ear2: [-0.8], heat: [2, 0] }], [0.4, { pos: [0, -0.48, 0], neck: [0.7], neck2: [0.3], head: [0.3], jaw: [0], footF2: [0.05, 0, 0.3], footH2: [0.06, 0, 0.22], ear2: [-0.8], heat: [2, 0.8] }], [0.68, { pos: [0, -0.02, 0], neck: [-0.4], neck2: [-0.3], head: [-0.5], jaw: [0.8], ear2: [-0.4], heat: [1.3, 1] }, 'out'], [1, {}]],
    die: [[0.16, { pos: [0, 0.02, -0.12], pelvis: [-0.12, 0, 0.1], neck: [-0.2, 0.3], head: [-0.4, 0.2, 0.3], jaw: [0.9], heat: [1.2, 0.3] }, 'out'], [0.5, { pos: [-0.3, -0.62, 0], pelvis: [0, 0, 1.15], neck: [0.1], neck2: [0], head: [-0.2], jaw: [0.6], footFL: [0.62, 0.3, 0.12], footFR: [0.95, 0.07, 0.1], footHL: [0.6, 0.3, -0.05], footHR: [0.93, 0.07, -0.12], toeFL: [0.3, 0, 1.45], toeFR: [0.2, 0, 1.45], toeHL: [0.3, 0, 1.45], toeHR: [0.3, 0, 1.45], heat: [0.3, -0.3] }, 'in'], [0.62, { pos: [-0.3, -0.79, 0], pelvis: [0, 0, 1.5], neck: [0.2, 0.12], neck2: [0.1, 0.1], head: [0.05, 0.1], jaw: [0.45], footFL: [0.62, 0.3, 0.12], footFR: [0.95, 0.07, 0.1], footHL: [0.6, 0.3, -0.05], footHR: [0.93, 0.07, -0.12], toeFL: [0.3, 0, 1.45], toeFR: [0.2, 0, 1.45], toeHL: [0.3, 0, 1.45], toeHR: [0.3, 0, 1.45], heat: [0, -0.6] }, 'out'], [1, { pos: [-0.3, -0.8, 0], pelvis: [0, 0, 1.52], neck: [0.3, 0.18], neck2: [0.2, 0.12], head: [0.1, 0.12], jaw: [0.35], footFL: [0.62, 0.3, 0.12], footFR: [0.95, 0.07, 0.1], footHL: [0.6, 0.3, -0.05], footHR: [0.93, 0.07, -0.12], toeFL: [0.3, 0, 1.45], toeFR: [0.2, 0, 1.45], toeHL: [0.3, 0, 1.45], toeHR: [0.3, 0, 1.45], tail0: [0, 0.15], heat: [0, -1] }]],
  }; clips.slam = [[0.36, { pos: [0, 0.12, -0.2], pelvis: [-0.75], chest: [-0.15], neck: [0.4], head: [0.4], jaw: [0.7], footF2: [0.04, 0.95, 0.12], toeF2: [0.2], footH2: [0.05, 0, 0.12], heat: [1.2, 0.8] }], [0.43, { pos: [0, 0.16, -0.22], pelvis: [-0.82], chest: [-0.15], neck: [0.4], head: [0.45], jaw: [0.8], footF2: [0.04, 1.02, 0.1], toeF2: [0.2], footH2: [0.05, 0, 0.12], heat: [1.5, 1] }, 'lin'], [0.505, { pos: [0, -0.26, 0.25], pelvis: [0.15], neck: [0.3], head: [-0.3], jaw: [0.6], footF2: [0.08, 0, 0.42], footH2: [0.05, 0, 0.1], heat: [1.5, 1] }, 'in'], [0.7, { pos: [0, -0.24, 0.22], pelvis: [0.12], neck: [0.3], head: [-0.3], jaw: [0.4], footF2: [0.08, 0, 0.42], footH2: [0.05, 0, 0.1], heat: [0.5] }], [1, {}]];
  clips.charge = [[0.4, { pos: [0, -0.24, -0.2], neck: [0.35], head: [-0.35], jaw: [0.4], footF2: [0.03, 0, 0.1], footH2: [0.03, 0, 0.12], ear2: [-0.6], heat: [1.2, 0.6] }], [0.5, { pos: [0, -0.1, 0.1], neck: [0.3], neck2: [0.1], head: [-0.3], jaw: [0.8], ear2: [-0.7], heat: [1.3, 0.9] }, 'in'], [0.86, { pos: [0, -0.1, 0.1], neck: [0.3], neck2: [0.1], head: [-0.3], jaw: [0.8], ear2: [-0.7], heat: [1.2, 0.8] }], [1, {}]]; clips.charge.free = clips.hit.free = 1; clips.cast.free = 0.8;
  const loco = (P, st) => {
    const v = st.speed, mv = smoothstep(0.05, 0.6, v), gal = smoothstep(3.8, 5.5, v), half = lerp(lerp(0.12, 0.27, clamp(v / 3)), 0.46, gal), duty = lerp(0.56, 0.32, gal), f = (v * duty) / (2 * half); st.ph = (st.ph + f * st.dt) % 1; const a = st.ph * PI * 2, t = st.t, idle = 1 - mv, br = sin(t * 2.6);
    for (const [n, tr, ga] of [['HL', 0, 0], ['HR', 0.5, 0.1], ['FR', 0.03, 0.52], ['FL', 0.53, 0.63]]) { const q = (st.ph + lerp(tr, ga, gal)) % 1, F = n[0] === 'F'; let z, y = 0, pt; if (q < duty) { const k = q / duty; z = lerp(half, -half, k); pt = smoothstep(0.6, 1, k) * 0.7; } else { const k = (q - duty) / (1 - duty); z = lerp(-half, half, k * k * (3 - 2 * k)); y = sin(k * PI) * lerp(0.13, 0.26, gal); pt = F ? lerp(0.7, 0, k) + sin(k * PI) * 0.9 : lerp(0.7, -0.2, k) + sin(k * PI) * 0.35; } P.add('foot' + n, n[1] === 'L' ? -0.04 * mv : 0.04 * mv, y * mv, (z + (F ? 0.03 : 0.02)) * mv); P.add('toe' + n, pt * mv); }
    const g = sin(a + 0.6), b2 = cos(a * 2);
    P.add('pos', 0, mv * (b2 * 0.018 * (1 - gal) + cos(a - 0.3) * 0.075 * gal - 0.03) + idle * br * 0.006, 0); P.add('pelvis', mv * (-0.05 + gal * 0.2 * sin(a + 0.2)), mv * (1 - gal) * 0.06 * cos(a), mv * (1 - gal) * 0.05 * sin(a)); P.add('spine', gal * -0.26 * g); P.add('chest', gal * 0.12 * sin(a - 0.5) + idle * br * 0.008, mv * (1 - gal) * -0.08 * cos(a));
    P.add('neck', gal * (0.1 - 0.12 * g) + mv * 0.08 + idle * 0.03 * sin(t * 0.9), idle * 0.18 * sin(t * 0.55) - st.turn * 0.06); P.add('neck2', gal * 0.1, idle * 0.15 * sin(t * 0.55 - 0.3)); P.add('head', -gal * 0.18 - mv * 0.05 + b2 * 0.03 * mv, idle * 0.1 * sin(t * 0.55 - 0.6)); P.add('jaw', idle * 0.05 * br + gal * 0.2 + 0.05 * mv * b2);
    P.add('scapL', mv * 0.14 * cos(a + PI)); P.add('scapR', mv * 0.14 * cos(a)); P.add2('ear', -gal * 0.5 + 0.06 * sin(t * 3.1)); for (let i = 0; i < 5; i++) P.add('tail' + i, gal * (0.12 + 0.12 * sin(a - i * 0.8)) + 0.05 * sin(t * 1.3 - i), (idle * 0.14 + 0.08) * sin(t * 1.9 - i * 0.7) + st.turn * -0.06);
  };
  return { base, clips, loco };
};
BUILD.hellhound = () => {
  const T = houndTail, rig = houndRig(); const p = (n) => rig.p(n), B = new Builder(rig), S = new Sculpt(rig, { k: 0.05, soft: 0.045, noise: 0.004, nf: 13, ao: 0.09 });
  const raw = [0.098, 0.026, 0.02], sinew = [0.16, 0.055, 0.038], char = [0.05, 0.038, 0.035], fr = [0.55, 0, 0.42, 0], fc = [0.95, 0, 0.72, 0], m = { mir: true, k: 0.022 };
  S.style(char, fc).ell('chest', [0, 0.9, 0.2], [0.2, 0.25, 0.31]).ell('spine', [0, 0.93, -0.16], [0.155, 0.17, 0.28]).ell('pelvis', [0, 0.95, -0.55], [0.15, 0.16, 0.2]).cone('spine', [0, 1.06, -0.45], [0, 1.09, 0.2], 0.05, 0.075);
  S.style(raw, fr).ell('chest', [0.05, 0.75, 0.33], [0.075, 0.12, 0.14], m).ell('spine', [0.075, 0.84, -0.2], [0.07, 0.1, 0.2], { ...m, col: sinew }).ell('scapL', [0.13, 0.98, 0.25], [0.055, 0.17, 0.12], { ...m, rot: [0.5, 0, 0] }).ell('scapL', [0.155, 0.9, 0.36], [0.06, 0.12, 0.08], { ...m, rot: [0.5, 0, 0], col: sinew });
  for (let i = 0; i < 6; i++) { const z = 0.24 - i * 0.075; S.cone('chest', [0.115, 1.02, z], [0.165, 0.9, z - 0.03], 0.017, 0.018, { mir: true, k: 0.018, col: sinew }).cone('chest', [0.165, 0.9, z - 0.03], [0.105, 0.76 + i * 0.012, z + 0.02], 0.018, 0.014, { mir: true, k: 0.018, col: sinew }); }
  S.style(char, fc).cone('neck', [0, 1.0, 0.34], [0, 1.16, 0.62], 0.19, 0.145).cone('neck2', [0, 1.16, 0.62], [0, 1.29, 0.82], 0.145, 0.1).style(raw, fr).cone('neck', [0.07, 0.86, 0.42], [0.05, 1.2, 0.78], 0.05, 0.032, { ...m, col: sinew }).cone('neck', [0.02, 0.88, 0.48], [0.018, 1.15, 0.76], 0.034, 0.026, m);
  const L3 = (a, b, t, o = [0, 0, 0]) => add3(mixv(p(a), p(b), t), o), fp = [0.185, 0.045, 0.335], hp = [0.175, 0.045, -0.655];
  S.cone('faL', p('faL'), p('fbL'), 0.105, 0.072, { mir: true, k: 0.03 }).ell('faL', L3('faL', 'fbL', 0.55, [0.012, 0.02, -0.05]), [0.045, 0.12, 0.065], { ...m, rot: [0.7, 0, 0], col: sinew }).ell('fbL', add3(p('fbL'), [0, 0.02, -0.03]), [0.034, 0.045, 0.045], m).cone('fbL', p('fbL'), p('fcL'), 0.069, 0.044, m).ell('fbL', L3('fbL', 'fcL', 0.28, [0.012, 0, 0.02]), [0.036, 0.1, 0.045], m).ell('fbL', L3('fbL', 'fcL', 0.3, [-0.008, 0, -0.024]), [0.03, 0.11, 0.032], { ...m, col: sinew }).ell('fcL', p('fcL'), [0.036, 0.04, 0.04], m).cone('fcL', p('fcL'), fp, 0.046, 0.048, { ...m, col: char });
  S.cone('haL', p('haL'), p('hbL'), 0.13, 0.078, { mir: true, k: 0.03 }).ell('haL', L3('haL', 'hbL', 0.4, [0.02, 0, -0.07]), [0.068, 0.19, 0.105], { ...m, rot: [-0.45, 0, 0] }).ell('haL', L3('haL', 'hbL', 0.45, [0.015, 0.04, 0.05]), [0.058, 0.17, 0.07], { ...m, rot: [-0.65, 0, 0], col: sinew }).ell('hbL', p('hbL'), [0.05, 0.055, 0.055], m).cone('hbL', p('hbL'), p('hcL'), 0.074, 0.038, m).ell('hbL', L3('hbL', 'hcL', 0.3, [0, -0.01, -0.035]), [0.04, 0.06, 0.12], { ...m, rot: [-0.6, 0, 0], col: sinew }).cone('hbL', L3('hbL', 'hcL', 0.45, [0, -0.0, -0.06]), add3(p('hcL'), [0, 0.02, -0.03]), 0.017, 0.016, { ...m, k: 0.012 }).ell('hcL', p('hcL'), [0.031, 0.04, 0.042], m).cone('hcL', p('hcL'), hp, 0.044, 0.047, { ...m, col: char });
  S.style(char, [0.7, 0, 0.6, 0]); S.o.soft = 0.03; for (const [b, q] of [['fcL', fp], ['hcL', hp]]) { S.ell(b, add3(q, [0, -0.005, 0.02]), [0.072, 0.045, 0.07], m); for (const [x, z] of [[-0.056, 0.055], [-0.02, 0.085], [0.02, 0.085], [0.056, 0.055]]) { const t = add3(q, [x, -0.012, z]); S.cone(b, add3(q, [x * 0.7, 0.004, 0.025]), t, 0.031, 0.028, { mir: true, k: 0.01 }); claw(B, b, add3(t, [0, 0.006, 0.006]), add3(t, [x * 0.2, -0.024, 0.085]), 0.0165, { bend: [0, 0.017, 0.006] }); } }
  T.push([0, 0.92, -1.7]); S.style(char, fc); for (let i = 0; i < 5; i++) S.cone('tail' + i, T[i], T[i + 1], 0.052 - i * 0.008, 0.044 - i * 0.008, { k: 0.03 }); S.cone('pelvis', [0, 1.0, -0.62], T[0], 0.08, 0.05);
  // head
  const hs = { soft: 0.022, k: 0.02 }, jw = { soft: 0.01, k: 0.016 }; S.style(char, [0.6, 0, 0.55, 0]);
  S.ell('head', [0, 1.34, 0.86], [0.088, 0.083, 0.115], hs).cone('head', [0, 1.325, 0.93], [0, 1.275, 1.165], 0.058, 0.041, hs).ell('head', [0, 1.29, 1.18], [0.038, 0.028, 0.032], { ...hs, k: 0.012 }).cone('head', [0.026, 1.268, 1.17], [0.052, 1.29, 0.96], 0.023, 0.03, { ...hs, mir: true, col: raw }).cone('head', [0.02, 1.376, 0.975], [0.075, 1.395, 0.9], 0.02, 0.017, { ...hs, mir: true, k: 0.012 }).ell('head', [0.073, 1.31, 0.895], [0.03, 0.036, 0.06], { ...hs, mir: true, col: raw }).cone('head', [0.03, 1.33, 1.02], [0.016, 1.303, 1.13], 0.012, 0.009, { ...hs, mir: true, k: 0.01 });
  S.cone('jaw', [0.06, 1.262, 0.89], [0.03, 1.192, 1.12], 0.03, 0.02, { ...jw, mir: true, col: raw }).cone('jaw', [-0.022, 1.19, 1.125], [0.022, 1.19, 1.125], 0.0215, 0.0215, jw).ell('jaw', [0, 1.215, 0.99], [0.045, 0.018, 0.1], jw);
  S.ell(null, [0, 1.237, 1.09], [0.062, 0.012, 0.12], { cut: true, k: 0.008, rot: [0.2, 0, 0], paint: true, soft: 0.02, col: [0.05, 0.004, 0], fx: [0, 0.35, 0.5, 0] }).ell(null, [0.047, 1.352, 0.978], [0.02, 0.014, 0.024], { cut: true, k: 0.01, mir: true, rot: [0, 0.6, 0.4] }).ell(null, [0.017, 1.287, 1.212], [0.008, 0.007, 0.014], { cut: true, k: 0.005, mir: true });
  B.add('flesh', blob([0.046, 1.351, 0.963], [0.0165, 0.0095, 0.015], 8, [0, 0, 0.35]), 'head', { ...GLOW, fx: [0, 0.95, 0.3, 0], mir: true });
  B.add('flesh', sweep([[0.05, 1.375, 0.85], [0.082, 1.445, 0.82], [0.1, 1.51, 0.765], [0.105, 1.555, 0.7]], [[0.028, 0.012], [0.032, 0.007], [0.018, 0.005], [0.001, 0.001]], { rings: 7, seg: 8, up: [0.8, 0, 0.5] }), 'earL', { col: char, col2: raw, fx: [0.2, 0, 0.6, 0], mir: true });
  const R = rng(3); for (let i = 0; i < 8; i++) { const t = i / 7, big = i === 1 ? 2.6 : i === 5 ? 1.6 : 0.85 + R() * 0.4; const u = [lerp(0.012, 0.05, sqrt(t)), lerp(1.254, 1.27, t), lerp(1.2, 1.0, t)], d = [lerp(0.01, 0.045, sqrt(t)), lerp(1.203, 1.232, t), lerp(1.142, 0.985, t)]; for (const [bn, q, s] of [['head', u, -1], ['jaw', d, 1]]) B.add('flesh', sweep([q, add3(q, [0.002, s * 0.017 * big, 0.003]), add3(q, [0, s * 0.031 * big, -0.006])], [0.0085, 0.0065, 0.0005], { rings: 3, seg: 5 }), bn, { col: [0.32, 0.26, 0.18], col2: [0.6, 0.52, 0.4], fx: [0, 0, 0.35, 0], mir: true }); }
  B.add('flesh', sweep([[0, 1.225, 0.95], [0, 1.232, 1.05], [0, 1.218, 1.12], [0, 1.2, 1.17]], [[0.024, 0.008], [0.026, 0.008], [0.022, 0.006], [0.002, 0.002]], { rings: 6, seg: 7, up: [0, 1, 0] }), 'jaw', { col: [0.25, 0.03, 0.01], fx: [0.4, 0.25, 0.3, 0] });
  // bone spines along the back, brow horns, flames
  const spine = [[0, 1.43, 0.8, 'head'], [0, 1.355, 0.66, 'neck2'], [0, 1.28, 0.52, 'neck'], [0, 1.2, 0.36, 'chest'], [0, 1.165, 0.2, 'chest'], [0, 1.15, 0.04, 'chest'], [0, 1.13, -0.12, 'spine'], [0, 1.115, -0.28, 'spine'], [0, 1.1, -0.44, 'pelvis'], [0, 1.08, -0.58, 'pelvis']];
  spine.forEach(([x, y, z, b], i) => { const h = 0.075 + 0.075 * sin((i / 9) * PI); for (const s of i < 6 ? [-1, 1] : [0]) B.add('flesh', sweep([[s * 0.045, y - 0.035, z], [s * 0.065, y + h * 0.45, z - 0.025], [s * 0.07, y + h, z - 0.09]], [0.02, 0.013, 0.0008], { rings: 4, seg: 6 }), b, HORN); });
  B.add('flesh', sweep([[0.052, 1.4, 0.9], [0.09, 1.45, 0.88], [0.125, 1.475, 0.8], [0.13, 1.5, 0.7]], [0.019, 0.016, 0.0105, 0.0008], { rings: 9, seg: 7, ridge: 0.12, ridges: 6 }), 'head', { ...HORN, mir: true });
  const fr2 = rng(9); [[1.41, 0.78, 'head', 0.26, 2], [1.35, 0.68, 'neck2', 0.36, 3], [1.28, 0.56, 'neck2', 0.42, 3], [1.23, 0.44, 'neck', 0.46, 3], [1.18, 0.31, 'chest', 0.42, 3], [1.15, 0.16, 'chest', 0.36, 2], [1.11, 0.04, 'chest', 0.27, 2], [1.09, -0.07, 'chest', 0.2, 1], [1.08, -0.17, 'spine', 0.15, 1]].forEach(([y, z, b, s, n]) => { for (let i = 0; i < n; i++) B.flame(b, [(i - (n - 1) / 2) * 0.09 + (fr2() - 0.5) * 0.03, y - 0.04 - abs(i - (n - 1) / 2) * 0.03, z + (fr2() - 0.5) * 0.06], s * (0.8 + fr2() * 0.4)); });
  for (let i = 5; i < 14; i++) { const k = i / 2.8, j = min(4, floor(k)); B.flame('tail' + j, add3(mixv(T[j], T[j + 1], k - j), [0, -0.02, 0]), 0.1 + i * 0.012); }
  const hb = [[-0.2, 1.1, 0.76], [0.2, 1.5, 1.4]]; B.body('flesh', S.mesh(0.046, { hole: hb })); B.body('flesh', S.mesh(0.0195, { box: hb }));
  const { base, clips, loco } = houndMoves();
  return finishDef(rig, B, base, clips, loco, { height: 1.4, radius: 0.55, bound: 2.4, muzzle: ['head', [0, -0.07, 0.36]], maps: { flesh: 'skin' }, scl: { flesh: 2.6 }, cs: 1.0 });
};
/* ================================================================ WARLORD ================================================================= */
BUILD.warlord = () => {
  const W = { a: [0.1, 1.5, -0.17], b: [0.5, 1.86, -0.34], c: [0.84, 2.28, -0.3], f: [[2.1, 2.2, -0.55], [2.0, 1.32, -0.6], [1.48, 0.68, -0.55], [0.86, 0.46, -0.46]], hip: [0.08, 1.0, -0.16] };
  const T = [[0, 0.98, -0.13], [0, 0.86, -0.32], [0, 0.72, -0.52], [0, 0.58, -0.74], [0, 0.47, -0.98], [0, 0.42, -1.24], [0, 0.45, -1.52]];
  const rig = new Rig([['pelvis', null, [0, 1.0, -0.01]], ['spine', 'pelvis', [0, 1.14, 0]], ['chest', 'spine', [0, 1.32, 0]], ['neck', 'chest', [0, 1.62, 0.05]], ['head', 'neck', [0, 1.7, 0.1]], ['jaw', 'head', [0, 1.715, 0.125]], ...armDefs([0.29, 1.52, -0.01], 0.68, 0.33, 0.31, 0.1, 0.08), ...legDefs([0.145, 0.97, 0], 0.45, 0.42, 0.015),
    ...T.slice(0, 6).map((t, i) => ['tail' + i, i ? 'tail' + (i - 1) : 'pelvis', t]), ...wingDefs('chest', W), ['tab0', 'pelvis', [0, 0.98, 0.17]], ['tab1', 'tab0', [0, 0.72, 0.19]]], 2.5);
  for (const [s, L] of [[1, 'L'], [-1, 'R']]) { rig.legs.push({ id: L, bones: ['thigh' + L, 'shin' + L, 'foot' + L], pole: [0, 0, 1], pivot: [0.157 * s, 0, 0.08], yaw: 0.3 * s }); rig.arms.push({ id: L, bones: ['arm' + L, 'fore' + L, 'hand' + L], pole: [0.45 * s, -0.35, -0.8], mode: s > 0 ? 'fk' : 'weapon' }); }
  rig.finish(); const B = new Builder(rig), p = (n) => rig.p(n), al = (A, C, t, o = [0, 0, 0]) => add3(mixv(p(A), p(C), t), o);
  const S = new Sculpt(rig, { k: 0.035, soft: 0.032, noise: 0.0025, nf: 17, ao: 0.07 }), skin = [0.088, 0.029, 0.024], char = [0.05, 0.035, 0.032], fs = [0.42, 0, 0.5, 0], fc = [0.95, 0, 0.7, 0], m = { mir: true, k: 0.016 };
  S.style(char, fc).ell('pelvis', [0, 1.0, -0.01], [0.165, 0.12, 0.125]).ell('pelvis', [0.075, 0.97, -0.09], [0.085, 0.1, 0.075], { mir: true, k: 0.025 }).style(skin, fs).ell('spine', [0, 1.17, 0.0], [0.15, 0.14, 0.108]).ell('chest', [0, 1.4, -0.02], [0.215, 0.2, 0.15]).ell('chest', [0, 1.52, -0.05], [0.2, 0.1, 0.12]);
  S.ell('chest', [0.1, 1.455, 0.095], [0.115, 0.082, 0.062], { ...m, k: 0.014, rot: [0, 0.35, 0.15] }).ell('chest', [0.19, 1.34, -0.05], [0.07, 0.19, 0.085], { ...m, rot: [0, 0, 0.18] }).ell('chest', [0.09, 1.46, -0.135], [0.09, 0.12, 0.05], m).cone('clavL', [0.03, 1.6, -0.02], [0.24, 1.555, -0.02], 0.075, 0.066, { mir: true }).cone('neck', [0.06, 1.58, -0.06], [0.03, 1.72, 0.03], 0.06, 0.05, m);
  for (let r = 0; r < 4; r++) S.ell(r < 1 ? 'chest' : 'spine', [0.045, 1.315 - r * 0.068, 0.112 - r * 0.006], [0.042, 0.034, 0.028], { ...m, k: 0.012, fx: [0.8, 0, 0.5, 0] }); for (let r = 0; r < 4; r++) S.cone(r < 2 ? 'chest' : 'spine', [0.12, 1.33 - r * 0.052, 0.09], [0.172, 1.35 - r * 0.052, 0.035], 0.018, 0.02, { ...m, k: 0.012 });
  S.style(char, fc).cone('chest', [0, 1.5, 0.11], [0, 1.3, 0.118], 0.022, 0.012, { k: 0.03, fx: [1, 0, 0.6, 0] }).cone('neck', [0, 1.56, 0.0], [0, 1.72, 0.08], 0.095, 0.075).cone('neck', [0.07, 1.54, 0.06], [0.05, 1.71, 0.08], 0.024, 0.02, m);
  S.style(skin, fs).cone('armL', p('armL'), p('foreL'), 0.082, 0.062, { mir: true }).ell('armL', al('armL', 'foreL', 0.05, [0.02, 0.012, 0]), [0.105, 0.115, 0.108], { ...m, k: 0.022, rot: [0, 0, 0.68] }).ell('armL', al('armL', 'foreL', 0.55, [0, 0, 0.042]), [0.052, 0.115, 0.05], { ...m, rot: [0, 0, 0.68] }).ell('armL', al('armL', 'foreL', 0.5, [0.005, 0, -0.045]), [0.055, 0.13, 0.05], { ...m, rot: [0, 0, 0.68] });
  S.cone('foreL', p('foreL'), p('handL'), 0.062, 0.043, { mir: true, col: char, fx: fc }).ell('foreL', al('foreL', 'handL', 0.25, [0.018, 0.014, 0.015]), [0.052, 0.11, 0.055], { ...m, rot: [0, 0, 0.68] }).ell('foreL', al('foreL', 'handL', 0.3, [-0.012, -0.012, -0.02]), [0.045, 0.1, 0.046], { ...m, rot: [0, 0, 0.68] }).ell('foreL', p('foreL'), [0.05, 0.05, 0.056], m);
  S.style(char, fc).cone('thighL', p('thighL'), p('shinL'), 0.118, 0.074, { mir: true }).ell('thighL', al('thighL', 'shinL', 0.42, [0.035, 0, 0.05]), [0.066, 0.17, 0.062], m).ell('thighL', al('thighL', 'shinL', 0.55, [-0.035, 0, 0.045]), [0.055, 0.13, 0.055], m).ell('thighL', al('thighL', 'shinL', 0.45, [0, 0, -0.05]), [0.075, 0.18, 0.062], m).ell('shinL', p('shinL'), [0.062, 0.07, 0.066], m);
  S.cone('shinL', p('shinL'), p('footL'), 0.066, 0.047, { mir: true, col: char, fx: fc }).ell('shinL', al('shinL', 'footL', 0.28, [0.005, 0, -0.045]), [0.062, 0.125, 0.058], m); const f0 = p('footL'); S.style(char, fc).cone('footL', f0, add3(f0, [0.005, -0.05, 0.1]), 0.055, 0.05, { mir: true }).cone('footL', f0, add3(f0, [0, -0.06, -0.05]), 0.046, 0.036, { mir: true });
  for (const [x, z] of [[-0.05, 0.17], [0, 0.195], [0.05, 0.17]]) { const q = add3(f0, [x, -0.068, z]); S.cone('footL', add3(f0, [x * 0.6, -0.055, 0.09]), q, 0.037, 0.028, { mir: true, k: 0.014 }); claw(B, 'footL', add3(q, [0, 0.006, 0.005]), add3(q, [x * 0.2, -0.03, 0.095]), 0.021, { bend: [0, 0.018, 0] }); }
  T.forEach((t, i) => { if (i < 6) S.cone('tail' + i, t, T[i + 1], 0.085 - i * 0.012, 0.073 - i * 0.012, { k: 0.03 }); }); S.cone('pelvis', [0, 1.02, -0.05], T[0], 0.09, 0.08);
  T.slice(0, 6).forEach((t, i) => { for (const k of [0.15, 0.65]) { const q = mixv(t, T[i + 1], k), h = 0.085 - i * 0.008, r = 0.08 - (i + k) * 0.0125; B.add('flesh', sweep([add3(q, [0, r * 0.7, 0]), add3(q, [0, r + h * 0.5, -0.02]), add3(q, [0, r + h, -0.07])], [[0.012, 0.025], [0.01, 0.017], 0.001].map((v) => (Array.isArray(v) ? v : [v, v])), { rings: 4, seg: 6, up: [1, 0, 0] }), 'tail' + i, HORN); } });
  B.add('flesh', sweep([[0, 0.45, -1.5], [0, 0.48, -1.62], [0, 0.55, -1.74], [0, 0.68, -1.88]], [[0.022, 0.022], [0.085, 0.022], [0.055, 0.016], [0.002, 0.002]], { rings: 9, seg: 8, up: [0, 0.7, 0.7] }), 'tail5', { col: char, fx: [0.6, 0, 0.4, 0] });
  // free claw hand
  const h = p('handL'), hd = [sin(0.68), -cos(0.68), 0], H = (d, z, y = 0) => add3(add3(h, hd, d), [-hd[1] * y, hd[0] * y, z]); S.style(char, fc); S.o.soft = 0.018; S.cone('handL', H(0.01, 0), H(0.085, 0), 0.042, 0.046, { k: 0.02 });
  for (const z of [-0.05, -0.018, 0.018, 0.05]) { S.cone('handL', H(0.08, z), H(0.13, z * 1.25, 0.008), 0.0225, 0.02, { k: 0.012 }).cone('fingL', H(0.13, z * 1.25, 0.008), H(0.205, z * 1.4, -0.012), 0.0205, 0.0165, { k: 0.008 }); claw(B, 'fingL', H(0.195, z * 1.38, -0.008), H(0.3, z * 1.5, -0.06), 0.0165, { mir: false, bend: [0.015, 0.012, 0] }); }
  S.cone('handL', H(0.03, 0.035), H(0.105, 0.088, -0.022), 0.022, 0.018, { k: 0.012 }); claw(B, 'handL', H(0.095, 0.082, -0.018), H(0.18, 0.115, -0.06), 0.0155, { mir: false, bend: [0.012, 0.012, 0] }); fist(S, B, rig, 'handR', 1.42, {}); S.o.soft = 0.032;
  // head: heavy demon skull under a horned crown-helm
  const hs = { soft: 0.02, k: 0.016 }, hm = { ...hs, mir: true, k: 0.011 }, jw = { soft: 0.01, k: 0.014 }; S.style(skin, [0.35, 0, 0.48, 0]);
  S.ell('head', [0, 1.835, 0.085], [0.088, 0.105, 0.11], hs).ell('head', [0, 1.775, 0.165], [0.05, 0.036, 0.05], hs).cone('head', [0.01, 1.835, 0.192], [0.082, 1.862, 0.135], 0.02, 0.016, { ...hm, col: char }).ell('head', [0.062, 1.788, 0.142], [0.031, 0.019, 0.042], { ...hm, rot: [0, 0.6, 0.35] }).cone('head', [0, 1.828, 0.188], [0, 1.787, 0.213], 0.014, 0.0155, { ...hs, k: 0.01 }).ell('head', [0.013, 1.782, 0.207], [0.013, 0.01, 0.014], { ...hm, k: 0.006 }).cone('head', [0.045, 1.762, 0.17], [0.0, 1.758, 0.198], 0.0125, 0.014, hm);
  S.cone('jaw', [0.068, 1.74, 0.09], [0.04, 1.68, 0.17], 0.026, 0.021, { ...jw, mir: true }).cone('jaw', [-0.034, 1.676, 0.178], [0.034, 1.676, 0.178], 0.022, 0.022, jw).cone('jaw', [0, 1.665, 0.185], [0, 1.625, 0.205], 0.02, 0.008, jw).ell('jaw', [0, 1.705, 0.12], [0.05, 0.02, 0.06], jw).cone('jaw', [0.052, 1.69, 0.135], [0.062, 1.645, 0.13], 0.012, 0.004, { ...jw, mir: true });
  S.ell(null, [0, 1.722, 0.18], [0.058, 0.0125, 0.065], { cut: true, k: 0.007, paint: true, soft: 0.01, col: [0.04, 0.003, 0], fx: [0, 0.13, 0.5, 0] }).ell(null, [0.038, 1.825, 0.19], [0.0235, 0.013, 0.026], { cut: true, k: 0.008, mir: true, rot: [0, 0.4, 0.35], paint: true, soft: 0.006, col: [0.02, 0, 0], fx: [0, 0.05, 0.6, 0] }).ell(null, [0.0085, 1.774, 0.226], [0.0045, 0.0065, 0.01], { cut: true, k: 0.004, mir: true });
  B.add('flesh', blob([0.037, 1.824, 0.1705], [0.0135, 0.0068, 0.0115], 10, [0, 0, 0.38]), 'head', { ...GLOW, fx: [0, 0.95, 0.3, 0], mir: true });
  const R = rng(8); for (let i = 0; i < 6; i++) { const t = i / 5, x = lerp(0.007, 0.05, Math.pow(t, 0.7)), z = lerp(0.203, 0.14, t * t), up = i === 2 ? 2.3 : 0.7 + R() * 0.7, dn = i === 2 ? 0.4 : i === 3 ? 3.4 : 0.6 + R() * 0.7; B.add('flesh', sweep([[x, 1.752, z], [x, 1.752 - 0.012 * up, z + 0.004], [x, 1.752 - 0.024 * up, z - 0.002]], [0.0068, 0.0052, 0.0004], { rings: 3, seg: 6 }), 'head', { col: [0.3, 0.24, 0.16], col2: [0.55, 0.46, 0.33], fx: [0, 0, 0.35, 0], mir: true }); B.add('flesh', sweep([[x * 0.95, 1.69, z - 0.012], [x * 1.05, 1.69 + 0.014 * dn, z - 0.004], [x, 1.69 + 0.027 * dn, z - 0.006]], [0.0072, 0.0055, 0.0004], { rings: 3, seg: 6 }), 'jaw', { col: [0.3, 0.24, 0.16], col2: [0.55, 0.46, 0.33], fx: [0, 0, 0.35, 0], mir: true }); }
  const hb = [[-0.115, 1.6, -0.02], [0.115, 2.0, 0.3]]; B.body('flesh', S.mesh(0.0245, { hole: hb })); B.body('flesh', S.mesh(0.0098, { box: hb }));
  const K = new Sculpt(rig, { k: 0.014, soft: 0.03, noise: 0.0012, nf: 30, ao: 0.05 }); K.style(IRON.col, IRON.fx);
  K.ell('head', [0, 1.875, 0.068], [0.108, 0.098, 0.13], { k: 0.01 }).cone('head', [0, 1.83, 0.2], [0, 1.95, 0.155], 0.0095, 0.016, { k: 0.02 }).cone('head', [0, 1.95, 0.155], [0, 1.96, -0.03], 0.02, 0.018, { k: 0.02 }).cone('head', [0.0, 1.868, 0.2], [0.094, 1.892, 0.13], 0.0145, 0.0145, { mir: true, k: 0.01 }).cone('head', [0.094, 1.885, 0.12], [0.098, 1.75, 0.1], 0.0165, 0.012, { mir: true, k: 0.012 }).cone('head', [0.098, 1.75, 0.1], [0.075, 1.7, 0.15], 0.012, 0.004, { mir: true, k: 0.01 }).ell('head', [0, 1.79, -0.02], [0.098, 0.1, 0.06]);
  K.ell(null, [0, 1.76, 0.2], [0.082, 0.105, 0.12], { cut: true, k: 0.006 }); B.body('metal', K.mesh(0.0115));
  const horn = { rings: 34, seg: 11, ridge: 0.11, ridges: 17 }; B.add('flesh', sweep([[0.075, 1.93, 0.07], [0.16, 1.985, 0.07], [0.25, 1.97, 0.05], [0.31, 2.0, 0.06], [0.325, 2.09, 0.11], [0.29, 2.17, 0.19]], [0.047, 0.045, 0.038, 0.029, 0.017, 0.0015], horn), 'head', { ...HORN, fx: [0.35, 0, 0.4, 0], mir: true });
  B.add('flesh', sweep([[0.05, 1.955, 0.0], [0.085, 2.03, -0.05], [0.1, 2.08, -0.12], [0.095, 2.11, -0.2]], [0.03, 0.025, 0.017, 0.001], { rings: 14, seg: 9, ridge: 0.1, ridges: 9 }), 'head', { ...HORN, mir: true }); for (let i = 0; i < 3; i++) B.add('metal', sweep([[0.02 + i * 0.03, 1.9, 0.185 - i * 0.022], [0.024 + i * 0.034, 1.945, 0.2 - i * 0.024], [0.026 + i * 0.038, 1.985 - i * 0.008, 0.185 - i * 0.022]], [[0.012, 0.008], [0.009, 0.006], [0.001, 0.001]], { rings: 4, seg: 6 }), 'head', { ...IRON, mir: true });
  // armour: spiked pauldrons, harness, belt, greaves
  const li = { local: true, mir: true };
  for (let i = 0; i < 4; i++) B.add('metal', band({ c: [0.03, 0.015, 0], prof: [[-0.22 + i * 0.066, 0.172 - i * 0.004], [-0.14 + i * 0.062, 0.165 - i * 0.012], [-0.05 + i * 0.056, 0.138 - i * 0.02], [0.05 + i * 0.03, 0.075 - i * 0.014], ...(i === 3 ? [[0.165, 0.004]] : [])], a0: -0.7, a1: PI + 0.7, sx: 1.1, nu: 18, nv: 5, edge: -0.025 }), [['armL', 0.7], ['clavL', 0.3]], { ...(i % 2 ? IRON2 : { ...IRON, fx: [0.2, 0, 0.42, 0.8] }), ...li });
  for (const [x, y, z, l] of [[0.1, 0.07, 0, 0.26], [0.13, 0.0, 0.09, 0.2], [0.13, 0.0, -0.09, 0.2], [0.165, -0.09, 0.03, 0.15]]) B.add('flesh', sweep([[x, y, z], [x + l * 0.45, y + l * 0.42, z * 1.25], [x + l * 0.55, y + l * 1.05, z * 1.3]], [0.036, 0.026, 0.001], { rings: 9, seg: 8, ridge: 0.08, ridges: 6 }), 'armL', { ...HORN, ...li });
  B.add('metal', band({ prof: [[-0.31, 0.077], [-0.27, 0.066], [-0.15, 0.087], [-0.04, 0.098], [-0.005, 0.112]], nu: 18, nv: 7 }), 'foreL', { ...IRON, fx: [0.2, 0, 0.42, 0.8], ...li }); for (let i = 0; i < 3; i++) B.add('metal', sweep([[0.075, -0.06 - i * 0.075, -0.02], [0.115, -0.035 - i * 0.075, -0.035], [0.15, 0.03 - i * 0.075, -0.05]], [[0.012, 0.026], [0.009, 0.017], [0.001, 0.001]], { rings: 5, seg: 6 }), 'foreL', { ...IRON2, ...li });
  B.add('metal', band({ prof: [[-0.4, 0.09], [-0.33, 0.072], [-0.18, 0.098], [-0.05, 0.1], [0.0, 0.112]], nu: 18, nv: 7, keel: 0.2 }), 'shinL', { ...IRON, fx: [0.2, 0, 0.42, 0.8], ...li }); B.add('metal', plate((u, v) => { const a = lerp(-1.5, 1.5, u), b = lerp(-1.1, 1.15, v), r = 0.1 + 0.045 * Math.pow(max(0, cos(a) * cos(b)), 5); return [sin(a) * cos(b) * r, 0.02 + sin(b) * 0.115, cos(a) * cos(b) * r]; }, 12, 8), 'shinL', { ...IRON, ...li }); B.add('flesh', sweep([[0, 0.05, 0.13], [0, 0.12, 0.175], [0, 0.2, 0.17]], [0.024, 0.015, 0.001], { rings: 6, seg: 7 }), 'shinL', { ...HORN, ...li });
  for (let i = 0; i < 4; i++) B.add('metal', band({ prof: [[0.98 - i * 0.055, 0.2 + i * 0.014], [1.03 - i * 0.052, 0.192 + i * 0.014], [1.085 - i * 0.05, 0.176 + i * 0.014]], sz: 0.86, nu: 28, nv: 3 }), 'pelvis', i ? IRON2 : IRON); B.add('metal', plate((u, v) => { const a = u * PI * 2, r = 0.075 * (1 - v); return [cos(a) * r, 0.995 + sin(a) * r * 1.15, 0.172 + 0.045 * sqrt(1 - (1 - v) ** 2)]; }, 16, 4, { closed: true, lip: 0.007 }), 'pelvis', IRON); B.add('metal', blob([0, 0.995, 0.214], [0.016, 0.022, 0.011], 10), 'pelvis', GLOW);
  for (let i = 0; i < 3; i++) B.add('metal', band({ c: [0.035, 0, 0], prof: [[-0.27 + i * 0.09, 0.19 - i * 0.006], [-0.19 + i * 0.09, 0.182 - i * 0.008], [-0.1 + i * 0.08, 0.166 - i * 0.01]], a0: -0.25, a1: 2.4, nu: 13, nv: 3, edge: -0.05 }), [['thighL', 0.6], ['pelvis', 0.4]], { ...(i % 2 ? IRON2 : { ...IRON, fx: [0.2, 0, 0.42, 0.8] }), ...li });
  // harness straps with a chest boss
  for (const s of [1, -1]) B.add('flesh', sweep([[s * 0.16, 1.6, 0.05], [s * 0.1, 1.545, 0.135], [s * 0.035, 1.47, 0.172], [0, 1.42, 0.16]], [[0.024, 0.008], [0.024, 0.008], [0.022, 0.008], [0.016, 0.008]], { rings: 10, seg: 6, up: [0, 0.3, 1] }), [['chest', 0.8], [s > 0 ? 'clavL' : 'clavR', 0.2]], { col: [0.07, 0.045, 0.032], fx: [0, 0, 0.6, 0] });
  B.add('metal', plate((u, v) => { const a = u * PI * 2, r = 0.062 * (1 - v) * (1 + 0.22 * cos(a * 4)); return [cos(a) * r, 1.435 + sin(a) * r, 0.15 + 0.04 * sqrt(1 - (1 - v) ** 2)]; }, 20, 4, { closed: true, lip: 0.005 }), 'chest', IRON); B.add('metal', blob([0, 1.435, 0.185], [0.016, 0.016, 0.01], 10), 'chest', { ...GLOW });
  clothGrid(B, (u, v, i) => { const x = u * 2 - 1, k = v * (0.85 + 0.15 * noise3(i * 1.7, 4, 3) - (i % 3 === 1 ? 0.12 : 0)); return [x * lerp(0.1, 0.15, k), 0.96 - k * 0.6, 0.232 + 0.02 * k + 0.016 * sin(x * 6)]; }, 10, 10, (v) => (v < 0.4 ? [['tab0', 1]] : [['tab0', 1.4 - v * 1.4], ['tab1', v]]), { col: [0.13, 0.02, 0.014], shade: (x, y) => 0.35 + 0.75 * smoothstep(0.4, 0.9, y) });
  buildWing(B, W, { r: 0.034, nu: 9, nv: 16, col: [0.058, 0.017, 0.0145], bone: char, sag: 0.13, uvs: 0.95, glow: 0.2, body: 'pelvis', seg: 9 });
  flamberge(B, 'handR', 1.5, 0.082, 0.02, { gz: 0.09, grip: 0.36, guard: 0.25, y: -0.1, flames: 13, fs: 0.36 });
  const fr = rng(4); for (const s of [-1, 1]) { const bn = s > 0 ? 'clavL' : 'clavR'; for (let i = 0; i < 3; i++) B.flame(bn, [s * (0.16 + i * 0.06), 1.62 - i * 0.012, -0.08 - fr() * 0.05], 0.2 + fr() * 0.12); } for (const [y, z, s] of [[1.9, -0.05, 0.2], [1.82, -0.07, 0.24], [1.72, -0.06, 0.26], [1.64, -0.1, 0.26]]) for (const x of [-0.035, 0.035]) B.flame(y > 1.75 ? 'head' : 'neck', [x, y, z], s);
  B.flame('tail5', [0, 0.52, -1.68], 0.2); B.flame('tail5', [0, 0.6, -1.79], 0.22);
  const fold = { wa2: [0.05, 0.75, 0.05], wb2: [0, 0.2, 0.35], wc2: [0, 0.1, 0], wf02: [0, 0.1, -0.95], wf12: [0, 0.1, -0.5], wf22: [0, 0.05, -0.2] }, open = { wa2: [0, 0.1, 0.12], wb2: [0, 0, 0], wc2: [0, 0, 0], wf02: [0, 0, 0.05], wf12: [0, 0, 0], wf22: [0, 0, 0] }, high = { wa2: [0, 0.45, 0.45], wb2: [0, 0.1, 0.1], wc2: [0, 0.1, 0], wf02: [0, 0.1, -0.1], wf12: [0, 0.1, 0], wf22: [0, 0, 0] }, down = { wa2: [0, -0.35, -0.25], wb2: [0, -0.2, -0.1], wc2: [0, -0.2, 0], wf02: [0, -0.2, -0.1], wf12: [0, -0.1, 0], wf22: [0, 0, 0] };
  const base = { pos: [0, -0.07, 0], pelvis: [0.08, -0.15], spine: [0.08, 0.04], chest: [0.08, 0.02], neck: [0.05], head: [-0.12, 0.1], jaw: [0.06], footL: [0.09, 0, 0.17], footR: [-0.09, 0, -0.17], toeR: [0], armR: [-0.42, -0.72, 0.3], dirR: [0.05, -0.22, 1], elR: [-0.2, 0, 0], armL: [0.45, -0.66, 0.34], elL: [0.3, 0, 0], handL: [-0.3], fingL: [-0.35], tail0: [0.1], tail4: [-0.15], ...fold };
  const clips = {
    attack1: [[0.34, { pos: [0, -0.1, -0.1], pelvis: [-0.02, -0.4], chest: [-0.14, -0.45, -0.06], head: [0, 0.75], jaw: [0.35], armR: [-0.42, 0.62, -0.12], dirR: [0.15, 0.55, -0.82], armL: [0.3, -0.25, 0.75], handL: [-0.7], fingL: [0], footR: [-0.12, 0, -0.28], heat: [0.9, 0.2], ...high }], [0.43, { pos: [0, -0.1, -0.14], pelvis: [-0.03, -0.46], chest: [-0.18, -0.52, -0.08], head: [0.02, 0.85], jaw: [0.5], armR: [-0.42, 0.66, -0.2], dirR: [0.2, 0.4, -0.9], armL: [0.3, -0.25, 0.75], handL: [-0.7], fingL: [0], footR: [-0.12, 0, -0.3], heat: [1.3, 0.4], ...high }, 'lin'], [0.505, { pos: [0, -0.2, 0.2], pelvis: [0.2, 0.2], chest: [0.26, 0.28], head: [-0.3, -0.35], jaw: [0.6], armR: [0.02, -0.08, 0.96], dirR: [0.25, 0.02, 1], armL: [0.7, -0.4, -0.35], footR: [-0.12, 0, 0.32], footL: [0.1, 0, 0.02], heat: [1.4, 0.5], ...open }, 'in'], [0.6, { pos: [0, -0.24, 0.23], pelvis: [0.26, 0.36], chest: [0.34, 0.42], head: [-0.35, -0.6], jaw: [0.4], armR: [0.46, -0.6, 0.58], dirR: [0.8, -0.35, 0.45], armL: [0.7, -0.4, -0.4], footR: [-0.12, 0, 0.34], footL: [0.1, 0, 0], heat: [0.6], ...open }, 'out'], [0.78, { pos: [0, -0.22, 0.2], pelvis: [0.24, 0.32], chest: [0.3, 0.38], head: [-0.3, -0.55], armR: [0.42, -0.64, 0.52], dirR: [0.78, -0.35, 0.48], armL: [0.65, -0.45, -0.25], footR: [-0.12, 0, 0.32], footL: [0.1, 0, 0] }], [1, {}]],
    attack2: [[0.34, { pos: [0, -0.16, -0.08], pelvis: [0.02, 0.35], chest: [0.04, 0.6], head: [-0.1, -0.8], jaw: [0.35], armR: [0.7, 0.0, 0.45], dirR: [0.75, 0.2, -0.62], armL: [0.7, -0.35, -0.2], heat: [0.9, 0.2], ...high }], [0.43, { pos: [0, -0.18, -0.1], pelvis: [0.02, 0.42], chest: [0.04, 0.7], head: [-0.1, -0.92], jaw: [0.5], armR: [0.72, 0.02, 0.4], dirR: [0.7, 0.15, -0.7], armL: [0.7, -0.35, -0.25], heat: [1.3, 0.4], ...high }, 'lin'], [0.5, { pos: [0, -0.24, 0.12], pelvis: [0.12, -0.12], chest: [0.16, -0.05], head: [-0.2, 0.1], jaw: [0.6], armR: [0, -0.2, 0.96], dirR: [0.3, -0.08, 1], armL: [0.8, -0.2, 0.1], footL: [0.14, 0, 0.34], heat: [1.4, 0.5], ...open }, 'in'], [0.58, { pos: [0, -0.24, 0.14], pelvis: [0.12, -0.4], chest: [0.16, -0.5], head: [-0.2, 0.8], jaw: [0.4], armR: [-0.86, -0.2, 0.28], dirR: [-0.95, -0.02, -0.1], armL: [0.6, -0.3, 0.55], footL: [0.14, 0, 0.34], heat: [0.6], ...open }, 'out'], [0.76, { pos: [0, -0.22, 0.12], pelvis: [0.12, -0.4], chest: [0.14, -0.5], head: [-0.2, 0.8], armR: [-0.86, -0.25, 0.18], dirR: [-0.9, -0.02, -0.3], armL: [0.6, -0.3, 0.55], footL: [0.14, 0, 0.34] }], [1, {}]],
    slam: [[0.3, { pos: [0, -0.04, -0.12], pelvis: [-0.12, -0.08], chest: [-0.3], head: [0.05, 0.08], jaw: [0.5], armR: [-0.1, 0.9, -0.05], dirR: [0.05, 0.6, -0.8], armL: [0.55, 0.6, 0.3], handL: [-0.6], fingL: [0], heat: [1.3, 0.5], ...high }], [0.43, { pos: [0, 0.03, -0.16], pelvis: [-0.17, -0.08], chest: [-0.38], head: [0.1, 0.08], jaw: [0.8], armR: [-0.08, 0.93, -0.16], dirR: [0.05, 0.25, -1], armL: [0.55, 0.68, 0.2], handL: [-0.6], fingL: [0], footR: [-0.1, 0.02, -0.17], toeR: [0.45], heat: [1.8, 0.8], ...high }], [0.5, { pos: [0, -0.4, 0.28], pelvis: [0.42], chest: [0.45], head: [-0.55], jaw: [0.7], armR: [0.14, -0.4, 0.84], dirR: [0.02, -0.18, 1], armL: [0.65, -0.65, 0.2], fingL: [-0.2], footL: [0.14, 0, 0.44], footR: [-0.12, 0, -0.3], toeR: [0.6], heat: [2, 0.9], ...down }, 'in'], [0.74, { pos: [0, -0.42, 0.28], pelvis: [0.44], chest: [0.45], head: [-0.5], jaw: [0.4], armR: [0.14, -0.44, 0.82], dirR: [0.02, -0.2, 1], armL: [0.65, -0.65, 0.2], footL: [0.14, 0, 0.44], footR: [-0.12, 0, -0.3], toeR: [0.6], heat: [0.9, 0.2], ...open }], [1, {}]],
    cast: [[0.3, { pos: [0, -0.08, -0.06], pelvis: [-0.04, 0.2], chest: [-0.1, 0.35], head: [-0.1, -0.45], jaw: [0.3], armL: [0.35, 0.3, 0.62], handL: [-1.0], fingL: [-0.1], armR: [-0.6, -0.65, 0.0], heat: [1.3, 0.3], ...open }], [0.43, { pos: [0, -0.08, -0.12], pelvis: [-0.08, 0.35], chest: [-0.16, 0.55], head: [-0.1, -0.8], jaw: [0.6], armL: [0.5, 0.68, -0.15], handL: [0.6], fingL: [-0.1], armR: [-0.6, -0.65, 0.05], heat: [1.8, 0.5], ...high }], [0.5, { pos: [0, -0.18, 0.18], pelvis: [0.14, -0.15], chest: [0.2, -0.3], head: [-0.3, 0.35], jaw: [0.7], armL: [0.02, 0.0, 0.98], handL: [-1.0], fingL: [0.15], armR: [-0.7, -0.6, -0.2], dirR: [-0.2, -0.1, 1], footL: [0.12, 0, 0.36], heat: [1.7, 0.4], ...open }, 'in'], [0.72, { pos: [0, -0.18, 0.18], pelvis: [0.14, -0.18], chest: [0.2, -0.35], head: [-0.3, 0.42], jaw: [0.4], armL: [0.05, -0.05, 0.96], handL: [-0.9], fingL: [0.1], armR: [-0.7, -0.6, -0.2], dirR: [-0.2, -0.1, 1], footL: [0.12, 0, 0.36], heat: [0.7], ...open }], [1, {}]],
    charge: [[0.4, { pos: [0, -0.28, -0.18], pelvis: [0.25, -0.3], chest: [0.2, -0.15], head: [-0.4, 0.4], jaw: [0.4], armR: [-0.6, -0.35, -0.5], dirR: [-0.2, -0.15, 1], armL: [0.5, -0.3, 0.7], footL: [0.12, 0, 0.24], footR: [-0.12, 0, -0.38], toeR: [0.45], heat: [1.4, 0.5], ...high }], [0.5, { pos: [0, -0.2, 0.2], pelvis: [0.4, -0.15], chest: [0.25, -0.2], head: [-0.6, 0.3], jaw: [0.7], armR: [-0.65, -0.3, -0.5], dirR: [-0.2, -0.05, 1], armL: [0.45, -0.1, 0.8], handL: [-0.6], fingL: [0], heat: [1.5, 0.7], ...down }, 'in'], [0.86, { pos: [0, -0.2, 0.2], pelvis: [0.4, -0.15], chest: [0.25, -0.2], head: [-0.6, 0.3], jaw: [0.7], armR: [-0.65, -0.3, -0.5], dirR: [-0.2, -0.05, 1], armL: [0.45, -0.1, 0.8], handL: [-0.6], fingL: [0], heat: [1.2, 0.5], ...high }], [1, {}]],
    roar: [[0.24, { pos: [0, -0.2, 0], pelvis: [0.18], chest: [0.35], head: [0.2], jaw: [0], armR: [-0.35, -0.6, 0.5], armL: [0.3, -0.6, 0.55], fingL: [-0.9], heat: [0.7], ...fold }], [0.44, { pos: [0, -0.08, 0], pelvis: [-0.08], chest: [-0.35], neck: [-0.2], head: [-0.4], jaw: [0.7], armR: [-0.85, -0.05, 0.2], dirR: [-0.5, 0.6, 0.5], armL: [0.85, 0, 0.2], handL: [-0.7], fingL: [0.1], footL: [0.14, 0, 0.15], footR: [-0.14, 0, -0.15], heat: [1.9, 0.8], ...open }, 'out'], [0.82, { pos: [0, -0.08, 0], pelvis: [-0.08], chest: [-0.38], neck: [-0.22], head: [-0.42, 0.1], jaw: [0.75], armR: [-0.86, 0, 0.15], dirR: [-0.5, 0.62, 0.45], armL: [0.86, 0.05, 0.15], handL: [-0.7], fingL: [0.1], footL: [0.14, 0, 0.15], footR: [-0.14, 0, -0.15], heat: [2, 0.8], ...open, wa2: [0, 0.18, 0.22] }], [1, {}]],
    hit: [[0.25, { pos: [0, -0.1, -0.05], chest: [-0.05, 0.15, 0.06], head: [-0.2, 0.3, 0.1], jaw: [0.35] }, 'out'], [1, {}]],
    stagger: [[0.14, { pos: [0, -0.1, -0.18], pelvis: [-0.2, 0.1], chest: [-0.3, 0.15], head: [-0.4], jaw: [0.8], armR: [-0.8, -0.2, 0], dirR: [-0.5, 0.3, 0.6], armL: [0.85, 0, 0.1], footR: [-0.12, 0, -0.44], ...open }, 'out'], [0.4, { pos: [0, -0.42, -0.06], pelvis: [0.38], chest: [0.42, -0.1], head: [0.3, 0.1], jaw: [0.4], armR: [-0.05, -0.62, 0.62], dirR: [0.05, -1, 0.25], armL: [0.35, -0.8, 0.25], fingL: [-0.7], footL: [0.14, 0, 0.24], footR: [-0.13, 0, -0.4], toeR: [0.8], heat: [0, -0.4], ...down }], [0.82, { pos: [0, -0.4, -0.06], pelvis: [0.38], chest: [0.46, 0.08], head: [0.25, -0.1], jaw: [0.3], armR: [-0.05, -0.62, 0.62], dirR: [0.05, -1, 0.25], armL: [0.35, -0.8, 0.25], fingL: [-0.7], footL: [0.14, 0, 0.24], footR: [-0.13, 0, -0.4], toeR: [0.8], heat: [0, -0.3], ...fold }], [1, {}]],
    spawn: [[0.001, { pos: [0, -0.5, 0], pelvis: [0.5], chest: [0.6], neck: [0.2], head: [0.4], jaw: [0], armR: [0.05, -0.45, 0.72], dirR: [0, -1, 0.1], armL: [0.1, -0.5, 0.65], fingL: [-0.9], footL: [0.12, 0, 0.26], footR: [-0.12, 0, -0.42], toeR: [0.9], heat: [2.2, 0], ...fold, wa2: [0.1, -0.5, 0.05], wb2: [0, -0.7, 0.3] }], [0.42, { pos: [0, -0.5, 0], pelvis: [0.5], chest: [0.6], neck: [0.2], head: [0.35], jaw: [0], armR: [0.05, -0.45, 0.72], dirR: [0, -1, 0.1], armL: [0.1, -0.5, 0.65], fingL: [-0.9], footL: [0.12, 0, 0.26], footR: [-0.12, 0, -0.42], toeR: [0.9], heat: [2.2, 0.6], ...fold, wa2: [0.1, -0.45, 0.05], wb2: [0, -0.6, 0.3] }], [0.66, { pos: [0, -0.06, 0], pelvis: [-0.05], chest: [-0.32], neck: [-0.2], head: [-0.4], jaw: [0.75], armR: [-0.8, -0.1, 0.25], dirR: [-0.4, 0.5, 0.7], armL: [0.85, 0, 0.2], handL: [-0.7], fingL: [0.1], heat: [2, 1], ...open }, 'out'], [0.85, { pos: [0, -0.06, 0], pelvis: [-0.05], chest: [-0.34], neck: [-0.2], head: [-0.42], jaw: [0.75], armR: [-0.8, -0.1, 0.25], dirR: [-0.4, 0.5, 0.7], armL: [0.85, 0, 0.2], handL: [-0.7], fingL: [0.1], heat: [1.5, 0.8], ...open }], [1, {}]],
    die: [[0.12, { pos: [0, -0.1, -0.14], pelvis: [-0.2], chest: [-0.38], head: [-0.5], jaw: [0.9], armR: [-0.85, 0, 0.1], dirR: [-0.5, 0.6, 0.4], armL: [0.86, 0.1, 0.1], heat: [2, 1], ...open }, 'out'], [0.34, { pos: [0, -0.53, -0.05], pelvis: [0.15], chest: [0.4], head: [0.3], jaw: [0.4], armR: [-0.1, -0.6, 0.62], dirR: [0.05, -1, 0.3], armL: [0.4, -0.8, 0.2], fingL: [-0.6], footL: [0.09, 0.03, -0.42], footR: [-0.09, 0.03, -0.46], toe2: [1.2], heat: [1, 0], ...down }, 'in'], [0.6, { pos: [0, -0.53, -0.05], pelvis: [-0.02], chest: [-0.3], neck: [-0.2], head: [-0.45], jaw: [0.8], armR: [-0.7, -0.5, 0.1], dirR: [-0.4, -0.1, 0.9], armL: [0.75, 0.3, 0.4], fingL: [0.1], footL: [0.09, 0.03, -0.42], footR: [-0.09, 0.03, -0.46], toe2: [1.3], heat: [2.2, 0.8], ...high }], [0.78, { pos: [0, -0.8, 0.3], pelvis: [1.38, 0, 0.05], chest: [0.05], head: [-0.2, 0.6], jaw: [0.5], armR: [-0.6, 0.45, 0.2], dirR: [-0.1, 0.95, 0.05], armL: [0.75, 0.3, 0.05], footL: [0.12, 0.05, -0.78], footR: [-0.14, 0.05, -0.8], toe2: [1.55, 0.2], heat: [0.3, -0.5], tail0: [-0.9], tail1: [-0.3], ...open, wa2: [0.1, 0.2, 0] }, 'in'], [1, { pos: [0, -0.81, 0.3], pelvis: [1.42, 0, 0.05], chest: [0.05], head: [-0.12, 0.75], jaw: [0.4], armR: [-0.6, 0.45, 0.2], dirR: [-0.1, 0.95, 0.05], armL: [0.75, 0.3, 0.05], fingL: [-0.6], footL: [0.12, 0.05, -0.78], footR: [-0.14, 0.05, -0.8], toe2: [1.55, 0.2], heat: [0, -1], tail0: [-1.25], tail1: [-0.35], tail2: [0.1], ...open, wa2: [0.05, -0.16, 0.05], wb2: [0, -0.08, 0], wf02: [0, 0, -0.4] }]],
  }; clips.charge.free = clips.hit.free = 1; clips.attack1.free = clips.attack2.free = clips.cast.free = 0.7;
  const loco = (P, st) => {
    const g = bipedGait(P, st, { S: 2.5, weapon: true, stride: 0.8, arm: 0.16, lean: 0.08, lift: 0.12 }), t = st.t, b = sin(t * 1.1), v = min(1, st.speed / 9);
    P.add2('wa', 0, b * 0.05 - v * 0.12, 0.05 * b + g.mv * 0.05 * cos(g.a * 2)); P.add2('wb', 0, sin(t * 1.1 - 0.6) * 0.05, -v * 0.1); for (let i = 0; i < 4; i++) { P.add2('wf' + i, 0, 0.05 * sin(t * 1.1 - 1 - i * 0.3), v * 0.2 * (1 - i / 4)); P.add2('wt' + i, 0, 0.08 * sin(t * 1.1 - 1.5 - i * 0.3)); }
    for (let i = 0; i < 6; i++) P.add('tail' + i, 0.05 * sin(t * 0.9 - i * 0.6) - g.mv * 0.05, 0.1 * sin(t * 1.0 - i * 0.7) + g.mv * 0.05 * sin(g.a - i * 0.6) - st.turn * 0.07); P.add('jaw', 0.04 * g.br); P.add('fingL', 0.12 * sin(t * 1.3)); P.add('tab0', -0.08 - g.mv * 0.2 + g.mv * 0.1 * cos(g.a * 2)); P.add('tab1', g.mv * 0.12 * cos(g.a * 2 - 0.8) + 0.03 * sin(t * 1.4));
  };
  return finishDef(rig, B, base, clips, loco, { height: 5.5, radius: 1.3, bound: 8, muzzle: ['handL', [0, -0.18, 0.02]], maps: { flesh: 'skin', metal: 'darkmetal', wing: 'leather' }, scl: { flesh: 0.85, metal: 0.6 }, cs: 0.44, wind: 0.03 });
};

function finishDef(rig, B, base, clips, loco, o) { if (clips.charge) clips.charge.free ??= 0.85; for (const k of ['attack1', 'attack2']) if (clips[k]) clips[k].free ??= 0.6; const c = compileClips(rig, base, clips), f = B.finish(), legCh = new Uint8Array(rig.nc); for (const l of rig.legs) for (const n of ['foot' + l.id, 'toe' + l.id]) for (let i = 0; i < 3; i++) legCh[rig.chan[n] + i] = 1; return { rig, ...f, ...c, loco, legCh, ...o }; }

export const models = { imp: (G) => makeModel(G, 'imp'), emberknight: (G) => makeModel(G, 'emberknight'), hellhound: (G) => makeModel(G, 'hellhound'), warlord: (G) => makeModel(G, 'warlord') };
// the kit is shared with the desert and void creatures
export { Rig, Sculpt, Builder, BUILD, makeModel, finishDef, sweep, plate, band, blob, claw, fist, clothGrid, armDefs, legDefs, wingDefs, buildWing, bipedGait, knightRig, knightMoves, knightBody, knightCloth, houndRig, houndMoves, add3, mixv };
