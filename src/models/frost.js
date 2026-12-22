// Frost-level creatures: dire wolf, wraith, frostguard, jotunn.
// Every creature is one bone hierarchy driving a few SkinnedMeshes. Organic bodies are signed-distance
// sculpts polygonised with surface nets (auto skin weights + baked AO), so joints never gap.
import * as THREE from 'three';
import { clamp, lerp, smoothstep, damp, wrapAngle, rng, noise3 } from '../util.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;
const fbm3 = (x, y, z) => noise3(x, y, z) * 0.6 + noise3(x * 2.1 + 5, y * 2.1, z * 2.1) * 0.3 + noise3(x * 4.3, y * 4.3 + 9, z * 4.3) * 0.15;
const hex = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const mixc = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const mulc = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const lp = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const nrm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const fl = (p) => [-p[0], p[1], p[2]];
const swapLR = (n) => (n.endsWith('L') ? n.slice(0, -1) + 'R' : n.endsWith('R') ? n.slice(0, -1) + 'L' : n);

/* ───────────────────────────── geometry builder ───────────────────────────── */
class Build {
  constructor(sk) { this.sk = sk; this.p = []; this.n = []; this.c = []; this.uv = []; this.si = []; this.sw = []; this.g = []; this.sy = []; this.ix = []; }
  get count() { return this.p.length / 3; }
  vert(p, n, c, skin, glow = 0, sway = 0, u = 0, v = 0) {
    const i = this.count; this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.c.push(c[0], c[1], c[2]); this.uv.push(u, v); this.g.push(glow); this.sy.push(sway);
    let s = typeof skin === 'string' ? [[this.sk.id(skin), 1]] : skin; if (s.length > 4) s = s.slice(0, 4);
    let t = 0; for (const q of s) t += q[1];
    for (let k = 0; k < 4; k++) { this.si.push(s[k] ? (typeof s[k][0] === 'string' ? this.sk.id(s[k][0]) : s[k][0]) : 0); this.sw.push(s[k] ? s[k][1] / t : 0); }
    return i;
  }
  /** recompute smooth normals for a vertex range from its triangles */
  smooth(v0, i0, flipFrom) {
    const N = new Float64Array((this.count - v0) * 3), P = this.p;
    if (flipFrom) { // orient whole surface away from a reference point
      let s = 0; for (let i = i0; i < this.ix.length; i += 3) { const [a, b, c] = [this.ix[i], this.ix[i + 1], this.ix[i + 2]]; const A = P.slice(a * 3, a * 3 + 3), n = cross(sub(P.slice(b * 3, b * 3 + 3), A), sub(P.slice(c * 3, c * 3 + 3), A)); const r = typeof flipFrom === 'function' ? flipFrom(A) : flipFrom; s += dot(n, sub(A, r)); }
      if (s < 0) for (let i = i0; i < this.ix.length; i += 3) { const t = this.ix[i + 1]; this.ix[i + 1] = this.ix[i + 2]; this.ix[i + 2] = t; }
    }
    for (let i = i0; i < this.ix.length; i += 3) {
      const a = this.ix[i], b = this.ix[i + 1], c = this.ix[i + 2];
      const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2], ux = P[b * 3] - ax, uy = P[b * 3 + 1] - ay, uz = P[b * 3 + 2] - az, vx = P[c * 3] - ax, vy = P[c * 3 + 1] - ay, vz = P[c * 3 + 2] - az;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const q of [a, b, c]) if (q >= v0) { const k = (q - v0) * 3; N[k] += nx; N[k + 1] += ny; N[k + 2] += nz; }
    }
    for (let k = 0; k < N.length; k += 3) { const l = Math.hypot(N[k], N[k + 1], N[k + 2]) || 1; this.n[v0 * 3 + k] = N[k] / l; this.n[v0 * 3 + k + 1] = N[k + 1] / l; this.n[v0 * 3 + k + 2] = N[k + 2] / l; }
  }
  /** swept tube. r(t) or array; o: {seg, skin|skinFn(t), color|colorFn(t,a), flat, tip, cap, glow, up, wob} */
  tube(pts, r, o = {}) {
    const m = o.sides || 6, nP = pts.length, v0 = this.count, i0 = this.ix.length; let up = o.up || [0.13, 0.31, 0.94];
    const rad = typeof r === 'function' ? r : (t) => { const f = t * (r.length - 1), i = Math.min(r.length - 2, Math.floor(f)); return lerp(r[i], r[i + 1], f - i); };
    for (let i = 0; i < nP; i++) {
      const t = i / (nP - 1), d = nrm(sub(pts[Math.min(nP - 1, i + 1)], pts[Math.max(0, i - 1)])); let s = cross(up, d); if (len(s) < 1e-3) s = cross([1, 0, 0], d); s = nrm(s); const w = cross(d, s); up = w;
      for (let j = 0; j < m; j++) {
        const a = (j / m) * TAU, x = Math.cos(a) * (o.flat || 1), y = Math.sin(a), R = rad(t) * (o.wob ? 1 + o.wob * noise3(pts[i][0] * 9 + j * 1.7, pts[i][1] * 9 + i, pts[i][2] * 9) : 1);
        const n = nrm(add(add([0, 0, 0], s, x), w, y)); this.vert(add(add(pts[i], s, x * R), w, y * R), n, o.colorFn ? o.colorFn(t, a) : o.color, o.skinFn ? o.skinFn(t) : o.skin, typeof o.glow === 'function' ? o.glow(t) : o.glow || 0);
      }
    }
    for (let i = 0; i < nP - 1; i++) for (let j = 0; j < m; j++) { const a = v0 + i * m + j, b = v0 + i * m + (j + 1) % m, c = a + m, d = b + m; this.ix.push(a, b, d, a, d, c); }
    const cap = (row, dir, p) => { const k = this.vert(p, dir, o.colorFn ? o.colorFn(row ? 1 : 0, 0) : o.color, o.skinFn ? o.skinFn(row ? 1 : 0) : o.skin, typeof o.glow === 'function' ? o.glow(row ? 1 : 0) : o.glow || 0); const b = v0 + (row ? nP - 1 : 0) * m; for (let j = 0; j < m; j++) row ? this.ix.push(b + j, b + (j + 1) % m, k) : this.ix.push(b + (j + 1) % m, b + j, k); };
    if (o.cap !== false) { cap(0, nrm(sub(pts[0], pts[1])), pts[0]); cap(1, nrm(sub(pts[nP - 1], pts[nP - 2])), pts[nP - 1]); }
    if (o.smooth) this.smooth(v0, i0);
  }
  /** faceted ice crystal, flat shaded */
  crystal(base, dir, L, r, o = {}) {
    const R = o.rnd || Math.random, m = o.sides || 5, d = nrm(dir); let s = nrm(cross(Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], d)); const w = cross(d, s), rings = [[-0.12, 0.75], [0.12, 1], [0.62, 0.72]], P = [];
    const a0 = R() * TAU, bend = [R() - 0.5, R() - 0.5, R() - 0.5];
    const js = []; for (let j = 0; j < m; j++) js.push(a0 + ((j + (R() - 0.5) * 0.5) / m) * TAU);
    for (const [t, k] of rings) P.push(js.map((a) => { const q = r * k * (0.85 + R() * 0.3); return add(add(add(add(base, d, t * L), s, Math.cos(a) * q), w, Math.sin(a) * q), bend, t * t * L * 0.12); }));
    const tip = add(add(base, d, L), bend, L * 0.12), c0 = o.c0 || hex(0x5f8fae), c1 = o.c1 || hex(0xd8f2ff), g = o.glow || 0;
    const tri = (a, b, c, ta, tb, tc) => { const n = nrm(cross(sub(b, a), sub(c, a))), cc = (t) => mulc(mixc(c0, c1, clamp(t)), 0.88 + R() * 0.2); const sh = 0; this.ix.push(this.vert(a, n, cc(ta), o.skin, g * (1 - ta), sh), this.vert(b, n, cc(tb), o.skin, g * (1 - tb), sh), this.vert(c, n, cc(tc), o.skin, g * (1 - tc), sh)); };
    for (let k = 0; k < 2; k++) for (let j = 0; j < m; j++) { const q = (j + 1) % m, ta = rings[k][0], tb = rings[k + 1][0]; tri(P[k][j], P[k][q], P[k + 1][q], ta, ta, tb); tri(P[k][j], P[k + 1][q], P[k + 1][j], ta, tb, tb); }
    for (let j = 0; j < m; j++) tri(P[2][j], P[2][(j + 1) % m], tip, 0.62, 0.62, 1);
    if (o.both) for (let j = 0; j < m; j++) tri(P[0][(j + 1) % m], P[0][j], add(base, d, -L * 0.45), 0, 0, 0);
  }
  /** parametric surface. o: {closed, skin|skinFn(p,u,v), color|colorFn(p,u,v), out(ref point), rim:radius, rimEdges:'tblr', sway(u,v), glow(u,v)} */
  patch(nu, nv, fn, o = {}) {
    const v0 = this.count, i0 = this.ix.length, w = o.closed ? nu : nu + 1, grid = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i < w; i++) { const u = i / nu, v = j / nv, p = fn(u, v); grid.push(p); this.vert(p, [0, 1, 0], o.colorFn ? o.colorFn(p, u, v) : o.color, o.skinFn ? o.skinFn(p, u, v) : o.skin, o.glow ? o.glow(u, v) : 0, o.sway ? o.sway(u, v) : 0, u, v * (o.vscale ?? 1)); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = v0 + j * w + i, b = v0 + j * w + (i + 1) % w, c = a + w, d = b + w; this.ix.push(a, b, d, a, d, c); }
    this.smooth(v0, i0, o.out);
    if (o.rim) {
      const e = o.rimEdges || (o.closed ? 'tb' : 'tblr'), rc = o.rimColor || o.color || mulc(o.colorFn(fn(0.5, 0.5), 0.5, 0.5), 1.2), line = (f, n, close) => { const pts = []; for (let i = 0; i <= n; i++) { const [u, v] = f(i / n); pts.push(fn(close && i === n ? 0 : u, v)); } this.tube(pts, () => o.rim, { sides: 3, cap: false, color: rc, colorFn: null, skinFn: o.skinFn ? (t) => { const [u, v] = f(t); return o.skinFn(fn(u, v), u, v); } : null, skin: o.skin }); };
      if (e.includes('t')) line((t) => [t, 0], nu, o.closed); if (e.includes('b')) line((t) => [t, 1], nu, o.closed);
      if (!o.closed) { if (e.includes('l')) line((t) => [0, t], nv); if (e.includes('r')) line((t) => [1, t], nv); }
    }
  }
  /** plate wrapped round the axis a->b. r(v,ang) radius; ang 0 = front. o.arc=[a0,a1] or closed; sx/sz ellipse; front dir */
  wrap(a, b, r, nu, nv, o = {}) {
    const d = nrm(sub(b, a)); let f = o.front || [0, 0, 1]; f = nrm(add(f, d, -dot(f, d))); const s = cross(d, f), arc = o.arc || [0, TAU], sx = o.sx || 1, sz = o.sz || 1;
    this.patch(nu, nv, (u, v) => { const an = lerp(arc[0], arc[1], u), R = r(v, an); return add(add(lp(a, b, v), f, Math.cos(an) * R * sz), s, Math.sin(an) * R * sx); }, { closed: !o.arc, out: (p) => { const t = dot(sub(p, a), d); return add(a, d, clamp(t, 0, len(sub(b, a)))); }, ...o });
  }
  ball(c, r, o) { this.wrap(add(c, [0, r, 0]), add(c, [0, -r, 0]), (v) => r * Math.sqrt(Math.max(0.0001, 1 - (1 - 2 * v) ** 2)), o.nu || 8, o.nv || 6, o); }

  /** polygonise a list of signed-distance primitives */
  sculpt(prims, o) {
    const cell = o.cell, tau = o.tau || cell * 1.1, disp = o.disp, S = prims.map((q) => prep(q, this.sk));
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const q of S) if (!q.cut) for (let k = 0; k < 3; k++) { const m = Math.max(q.r1, q.r2) * q.s[k] + cell * 2 + (o.pad || 0); lo[k] = Math.min(lo[k], q.a[k] - m, q.b[k] - m); hi[k] = Math.max(hi[k], q.a[k] + m, q.b[k] + m); }
    const n = lo.map((l, k) => Math.ceil((hi[k] - l) / cell) + 1), nx = n[0], ny = n[1], nz = n[2], F = new Float32Array(nx * ny * nz).fill(1), BS = 5, hd = cell * BS * 0.87 + cell;
    const evalSet = (L, x, y, z) => { let d = 1e3; for (let i = 0; i < L.length; i++) { const q = L[i], e = q.d(x, y, z); if (q.cut) { const h = Math.max(q.k - Math.abs(d + e), 0) / q.k; d = Math.max(d, -e) + h * h * q.k * 0.25; } else { const h = Math.max(q.k - Math.abs(d - e), 0) / q.k; d = Math.min(d, e) - h * h * q.k * 0.25; } } return disp ? d + disp(x, y, z) : d; };
    for (let bz = 0; bz < nz; bz += BS) for (let by = 0; by < ny; by += BS) for (let bx = 0; bx < nx; bx += BS) {
      const cx = lo[0] + (bx + BS / 2) * cell, cy = lo[1] + (by + BS / 2) * cell, cz = lo[2] + (bz + BS / 2) * cell; const L = []; let dm = 1e3;
      for (const q of S) { const e = q.d(cx, cy, cz); if (e < hd * q.lip + q.k + 0.02) L.push(q); if (!q.cut) dm = Math.min(dm, e / q.lip); }
      if (dm > hd * 1.3 + (o.pad || 0) + 0.02) continue;
      for (let z = bz; z < Math.min(nz, bz + BS); z++) for (let y = by; y < Math.min(ny, by + BS); y++) for (let x = bx; x < Math.min(nx, bx + BS); x++) F[x + nx * (y + ny * z)] = L.length ? evalSet(L, lo[0] + x * cell, lo[1] + y * cell, lo[2] + z * cell) : 1;
    }
    const id = new Int32Array(nx * ny * nz).fill(-1), v0 = this.count, i0 = this.ix.length, eps = cell * 0.35;
    const col = o.color;
    for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
      const i = x + nx * (y + ny * z); let mask = 0, sx = 0, sy = 0, sz = 0, c = 0; const f = [];
      for (let k = 0; k < 8; k++) { const v = F[i + (k & 1) + nx * (((k >> 1) & 1) + ny * (k >> 2))]; f.push(v); if (v < 0) mask |= 1 << k; }
      if (mask === 0 || mask === 255) continue;
      for (let a = 0; a < 8; a++) for (let ax = 0; ax < 3; ax++) { const b = a | (1 << ax); if (b === a || (f[a] < 0) === (f[b] < 0)) continue; const t = f[a] / (f[a] - f[b]); sx += (a & 1) + (ax === 0 ? t : 0); sy += ((a >> 1) & 1) + (ax === 1 ? t : 0); sz += (a >> 2) + (ax === 2 ? t : 0); c++; }
      let px = lo[0] + (x + sx / c) * cell, py = lo[1] + (y + sy / c) * cell, pz = lo[2] + (z + sz / c) * cell, gx, gy, gz;
      const near = S.filter((q) => q.d(px, py, pz) < cell * 3 * q.lip + q.k); const EE = (X, Y, Z) => evalSet(near, X, Y, Z);
      const grad = () => { gx = EE(px + eps, py, pz) - EE(px - eps, py, pz); gy = EE(px, py + eps, pz) - EE(px, py - eps, pz); gz = EE(px, py, pz + eps) - EE(px, py, pz - eps); const l = Math.hypot(gx, gy, gz) || 1; const g = l / (2 * eps); gx /= l; gy /= l; gz /= l; return g; };
      const g = grad(), d0 = clamp(EE(px, py, pz) / Math.max(g, 0.3), -cell * 0.5, cell * 0.5); px -= gx * d0; py -= gy * d0; pz -= gz * d0; grad();
      // baked occlusion + skin weights + blended colour
      const h1 = cell * 2.2, h2 = cell * 5, far = S.filter((q) => q.d(px, py, pz) < h2 * 2 * q.lip + q.k), E = (X, Y, Z) => evalSet(far, X, Y, Z), ao = clamp(0.5 * clamp(E(px + gx * h1, py + gy * h1, pz + gz * h1) / h1) + 0.5 * clamp(E(px + gx * h2, py + gy * h2, pz + gz * h2) / h2));
      let dmin = 1e9; const ds = near.map((q) => (q.cut ? 1e9 : q.d(px, py, pz))); for (const e of ds) if (e < dmin) dmin = e;
      const W = new Map(); let cr = 0, cg = 0, cb = 0, cw = 0, gl = 0;
      near.forEach((q, k) => { if (q.cut) return; const w = Math.exp(-(ds[k] - dmin) / tau); if (w < 0.02) return; W.set(q.bone, Math.max(W.get(q.bone) || 0, w)); const cc = q.c || col; cr += cc[0] * w; cg += cc[1] * w; cb += cc[2] * w; gl += q.g * w; cw += w; });
      let sk = o.skin || [...W].sort((a, b) => b[1] - a[1]).slice(0, 4);
      let cc = [cr / cw, cg / cw, cb / cw]; const P = [px, py, pz], N = [gx, gy, gz]; if (o.paint) cc = o.paint(cc, P, N, ao); const k = 0.38 + 0.62 * ao;
      id[i] = this.vert(P, N, mulc(cc, k), sk, gl / cw);
    }
    const quad = (a, b, c, d) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; const P = this.p, A = [P[a * 3], P[a * 3 + 1], P[a * 3 + 2]], C = [P[c * 3], P[c * 3 + 1], P[c * 3 + 2]], B = [P[b * 3], P[b * 3 + 1], P[b * 3 + 2]], D = [P[d * 3], P[d * 3 + 1], P[d * 3 + 2]], n = cross(sub(C, A), sub(D, B)), m = [this.n[a * 3] + this.n[c * 3], this.n[a * 3 + 1] + this.n[c * 3 + 1], this.n[a * 3 + 2] + this.n[c * 3 + 2]]; dot(n, m) > 0 ? this.ix.push(a, b, c, a, c, d) : this.ix.push(a, c, b, a, d, c); };
    for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
      const i = x + nx * (y + ny * z), s = F[i] < 0, Y = nx, Z = nx * ny;
      if (s !== F[i + 1] < 0) quad(id[i], id[i - Y], id[i - Y - Z], id[i - Z]);
      if (s !== F[i + Y] < 0) quad(id[i], id[i - 1], id[i - 1 - Z], id[i - Z]);
      if (s !== F[i + Z] < 0) quad(id[i], id[i - 1], id[i - 1 - Y], id[i - Y]);
    }
    if (o.keep) this.decimate(i0, o.keep); return { v0, v1: this.count, i0, i1: this.ix.length };
  }
  /** quadric half-edge collapse on the triangles i0..end (attributes are kept exactly); ratio = kept fraction */
  decimate(i0, ratio, maxErr = 1e9) {
    const ix = this.ix, P = this.p, C = this.c, mm = minmax(ix, i0), n0 = mm[0], n1 = mm[1] + 1, nv = n1 - n0, nt = (ix.length - i0) / 3, T = new Int32Array(nt * 3); for (let i = 0; i < T.length; i++) T[i] = ix[i0 + i] - n0;
    const q = new Float64Array(nv * 10), adj = Array.from({ length: nv }, () => []), dead = new Uint8Array(nt), gone = new Uint8Array(nv), ver = new Int32Array(nv), at = (v) => [P[(v + n0) * 3], P[(v + n0) * 3 + 1], P[(v + n0) * 3 + 2]];
    const plane = (a, b, c) => { const A = at(a), n = cross(sub(at(b), A), sub(at(c), A)), l = len(n) || 1e-12; return [n[0] / l, n[1] / l, n[2] / l, -dot(n, A) / l, l]; };
    for (let t = 0; t < nt; t++) { const [a, b, c] = [T[t * 3], T[t * 3 + 1], T[t * 3 + 2]], [x, y, z, w, l] = plane(a, b, c), k = [x * x, x * y, x * z, x * w, y * y, y * z, y * w, z * z, z * w, w * w]; for (const v of [a, b, c]) { adj[v].push(t); for (let i = 0; i < 10; i++) q[v * 10 + i] += k[i] * l; } }
    const err = (u, v) => { const [x, y, z] = at(v), Q = (i) => q[u * 10 + i] + q[v * 10 + i], U = (u + n0) * 3, W = (v + n0) * 3, e = Q(0) * x * x + 2 * Q(1) * x * y + 2 * Q(2) * x * z + 2 * Q(3) * x + Q(4) * y * y + 2 * Q(5) * y * z + 2 * Q(6) * y + Q(7) * z * z + 2 * Q(8) * z + Q(9); const d = sub(at(u), [x, y, z]), l2 = dot(d, d); const dc = Math.abs(C[U] - C[W]) + Math.abs(C[U + 1] - C[W + 1]) + Math.abs(C[U + 2] - C[W + 2]); return Math.abs(e) + l2 * l2 * (0.02 + dc * 0.12); };
    const H = [], push = (c, u, v) => { let i = H.length; const o = [c, u, v, ver[u], ver[v]]; H.push(o); while (i) { const p = (i - 1) >> 1; if (H[p][0] <= c) break; H[i] = H[p]; i = p; } H[i] = o; }, pop = () => { const r = H[0], o = H.pop(); if (H.length) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= H.length) break; if (c + 1 < H.length && H[c + 1][0] < H[c][0]) c++; if (H[c][0] >= o[0]) break; H[i] = H[c]; i = c; } H[i] = o; } return r; };
    const edge = (a, b) => { const e1 = err(a, b), e2 = err(b, a); e1 < e2 ? push(e1, a, b) : push(e2, b, a); }, ring = (v) => { const s = new Set(); for (const t of adj[v]) if (!dead[t]) for (let i = 0; i < 3; i++) if (T[t * 3 + i] !== v) s.add(T[t * 3 + i]); return s; };
    for (let v = 0; v < nv; v++) for (const w of ring(v)) if (w > v) edge(v, w);
    let live = nt; const goal = nt * ratio;
    while (live > goal && H.length) {
      const [ce, u, v, a, b] = pop(); if (ce > maxErr) break; if (gone[u] || gone[v] || ver[u] !== a || ver[v] !== b) continue; const ru = ring(u), rv = ring(v); let com = 0; for (const x of ru) if (rv.has(x)) com++; if (com !== 2) continue; { let nT = 0; for (const t of adj[u]) if (!dead[t]) nT++; if (nT !== ru.size) continue; } // never move an open border
      let ok = true; for (const t of adj[u]) { if (dead[t]) continue; const K = [T[t * 3], T[t * 3 + 1], T[t * 3 + 2]]; if (K.includes(v)) continue; const n = plane(...K), m = plane(...K.map((x) => (x === u ? v : x))); if (m[4] < 1e-10 || dot(n, m) < 0.35) { ok = false; break; } } if (!ok) continue;
      gone[u] = 1; for (const t of adj[u]) { if (dead[t]) continue; const K = [T[t * 3], T[t * 3 + 1], T[t * 3 + 2]]; if (K.includes(v)) { dead[t] = 1; live--; } else { for (let i = 0; i < 3; i++) if (T[t * 3 + i] === u) T[t * 3 + i] = v; adj[v].push(t); } } for (let i = 0; i < 10; i++) q[v * 10 + i] += q[u * 10 + i]; ver[v]++; for (const w of ring(v)) edge(v, w);
    }
    const keep = []; for (let t = 0; t < nt; t++) if (!dead[t]) keep.push(T[t * 3] + n0, T[t * 3 + 1] + n0, T[t * 3 + 2] + n0); ix.length = i0; for (const k of keep) ix.push(k);
  }
  geometry() {
    { // drop unreferenced vertices
      const map = new Int32Array(this.count).fill(-1); let n = 0; const old = [this.p, this.n, this.c, this.uv, this.si, this.sw, this.g, this.sy], ks = [3, 3, 3, 2, 4, 4, 1, 1], nw = old.map(() => []); for (let i = 0; i < this.ix.length; i++) { const v = this.ix[i]; if (map[v] < 0) { map[v] = n++; old.forEach((a, k) => { for (let j = 0; j < ks[k]; j++) nw[k].push(a[v * ks[k] + j]); }); } this.ix[i] = map[v]; } [this.p, this.n, this.c, this.uv, this.si, this.sw, this.g, this.sy] = nw;
    }
    const g = new THREE.BufferGeometry(), A = (n, a, k, T = Float32Array) => g.setAttribute(n, new THREE.BufferAttribute(new T(a), k));
    A('position', this.p, 3); A('normal', this.n, 3); A('color', this.c, 3); A('uv', this.uv, 2); A('skinIndex', this.si, 4, Uint16Array); A('skinWeight', this.sw, 4); A('aGlow', this.g, 1); A('aSway', this.sy, 1); g.setIndex(this.ix); return g;
  }
}
const minmax = (a, i0) => { let lo = 1e9, hi = 0; for (let i = i0; i < a.length; i++) { if (a[i] < lo) lo = a[i]; if (a[i] > hi) hi = a[i]; } return [lo, hi]; };
/** primitive: {b:bone, a, e(nd), r, r2, s:[sx,sy,sz], k, c, g, cut} or {poly:[[n,r]..]} */
function prep(q, sk) {
  const a = q.a, b = q.e || a, s = q.s || [1, 1, 1], r1 = q.r, r2 = q.r2 ?? q.r, ms = Math.min(s[0], s[1], s[2]);
  const o = { a, b, r1, r2, s, k: q.k ?? 0.03, cut: !!q.cut, bone: q.cut ? 0 : sk.id(q.b), c: q.c, g: q.g || 0, lip: 1 };
  if (q.poly) { const P = q.poly; o.d = (x, y, z) => { let m = -1e9; x -= a[0]; y -= a[1]; z -= a[2]; for (const [n, r] of P) { const e = n[0] * x + n[1] * y + n[2] * z - r; if (e > m) m = e; } return m; }; return o; }
  const ix = 1 / s[0], iy = 1 / s[1], iz = 1 / s[2], bx = (b[0] - a[0]) * ix, by = (b[1] - a[1]) * iy, bz = (b[2] - a[2]) * iz, bb = bx * bx + by * by + bz * bz || 1e-9; const uni = s[0] === 1 && s[1] === 1 && s[2] === 1;
  o.d = (x, y, z) => { x = (x - a[0]) * ix; y = (y - a[1]) * iy; z = (z - a[2]) * iz; let t = (x * bx + y * by + z * bz) / bb; t = t < 0 ? 0 : t > 1 ? 1 : t; const dx = x - bx * t, dy = y - by * t, dz = z - bz * t, l = Math.sqrt(dx * dx + dy * dy + dz * dz), r = r1 + (r2 - r1) * t; if (uni) return l - r; const gx = dx * ix, gy = dy * iy, gz = dz * iz, gl = Math.sqrt(gx * gx + gy * gy + gz * gz); return l < 1e-6 ? -r * ms : ((l - r) * l) / gl; };
  return o;
}
/** mirror primitives across X, swapping L/R bones */
const both = (list) => list.concat(list.map((q) => ({ ...q, b: q.b && swapLR(q.b), a: fl(q.a), e: q.e && fl(q.e), poly: q.poly && q.poly.map(([n, r]) => [fl(n), r]) })));

/* ───────────────────────────── skeleton ───────────────────────────── */
class Skel {
  constructor(list) { this.names = list.map((l) => l[0]); this.map = new Map(this.names.map((n, i) => [n, i])); this.parent = list.map((l) => (l[1] ? this.map.get(l[1]) : -1)); this.pos = list.map((l) => l[2]); this.off = list.map((l, i) => (this.parent[i] < 0 ? l[2] : sub(l[2], this.pos[this.parent[i]]))); }
  id(n) { const i = this.map.get(n); if (i === undefined) throw new Error('frost: no bone ' + n); return i; }
  at(n) { return this.pos[this.id(n)]; }
}
const withR = (list) => { const o = []; for (const l of list) { o.push(l); if (l[0].endsWith('L')) o.push([swapLR(l[0]), swapLR(l[1]), fl(l[2])]); } return o; };

/* ───────────────────────────── materials ───────────────────────────── */
let detail = null;
function fallbackTex() {
  if (detail) return detail; const N = 128, H = new Float32Array(N * N), a = new Uint8Array(N * N * 4), n = new Uint8Array(N * N * 4);
  const per = (x, y, f, s) => { const q = (i, j) => { const t = Math.sin(((i % f) + f) % f * 127.1 + ((j % f) + f) % f * 311.7 + s) * 43758.5; return t - Math.floor(t); }; const X = (x / N) * f, Y = (y / N) * f, i = Math.floor(X), j = Math.floor(Y), u = smoothstep(0, 1, X - i), v = smoothstep(0, 1, Y - j); return lerp(lerp(q(i, j), q(i + 1, j), u), lerp(q(i, j + 1), q(i + 1, j + 1), u), v); };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) H[y * N + x] = per(x, y, 6, 1) * 0.45 + per(x, y, 16, 2) * 0.3 + per(x, y, 40, 3) * 0.25;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x, h = H[i], dx = H[y * N + (x + 1) % N] - h, dy = H[((y + 1) % N) * N + x] - h, v = 90 + h * 120; a.set([v, v, v, 255], i * 4); const q = nrm([-dx * 4, -dy * 4, 1]); n.set([127 + q[0] * 127, 127 + q[1] * 127, 127 + q[2] * 127, 255], i * 4); }
  const mk = (d, srgb) => { const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
  return (detail = { map: mk(a, true), normalMap: mk(n), roughnessMap: mk(a) });
}
function texSet(G, name) { let t = null; try { t = G.tex && G.tex.get(name); } catch (e) { /* not ready */ } const f = fallbackTex(); return { map: t?.map || f.map, normalMap: t?.normalMap || f.normalMap, roughnessMap: t?.roughnessMap || f.roughnessMap }; }
let furTexture = null;
function furTex() {
  if (furTexture) return furTexture; const W = 256, H = 128, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), R = rng(77);
  for (let k = 0; k < 2; k++) for (let i = 0; i < 74; i++) { const u = R(), cx = k * 128 + 64, x0 = cx + (u - 0.5) * 104, L = H * (0.4 + 0.58 * R()) * (1 - Math.abs(u - 0.5) * 0.8), tip = cx + (u - 0.5) * 84 + (R() - 0.5) * 30, w = 1.5 + R() * 1.9, s = Math.floor(70 + R() * 185); g.fillStyle = `rgb(${s},${s},${s})`; g.beginPath(); g.moveTo(x0 - w, H); g.quadraticCurveTo(x0 - w, H - L * 0.6, tip, H - L); g.quadraticCurveTo(x0 + w, H - L * 0.6, x0 + w, H); g.fill(); }
  const im = g.getImageData(0, 0, W, H), d = im.data; for (let i = 0; i < d.length; i += 4) if (!d[i + 3]) d[i] = d[i + 1] = d[i + 2] = 130; const t = new THREE.DataTexture(new Uint8Array(d.buffer.slice(0)), W, H); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return (furTexture = t);
}
const NOISE = `
float fh(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float fn3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(fh(i),fh(i+vec3(1,0,0)),f.x),mix(fh(i+vec3(0,1,0)),fh(i+vec3(1,1,0)),f.x),f.y),mix(mix(fh(i+vec3(0,0,1)),fh(i+vec3(1,0,1)),f.x),mix(fh(i+vec3(0,1,1)),fh(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fnf(vec3 p){return fn3(p)*.6+fn3(p*2.3+7.)*.4;}
`;
/** kind options: {tex, scale, texAmt, rough, roughAmt, metal, nrm, frost, cracks, ice, fur, cloth, side, glow, env} */
function makeMat(G, U, k) {
  const t = texSet(G, k.tex || 'rock'), m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: k.rough ?? 0.8, metalness: k.metal ?? 0, side: k.double ? THREE.DoubleSide : THREE.FrontSide, envMapIntensity: k.env ?? 1 });
  if (k.fur) { m.map = furTex(); m.alphaTest = 0.32; }
  if (k.cloth) { m.transparent = true; m.forceSinglePass = true; }
  const def = ['TRI'], D = (c, n) => c && def.push(n); if (k.fur) def.length = 0; D(k.frost, 'FROST'); D(k.cracks, 'CRACKS'); D(k.ice, 'ICE'); D(k.fur, 'FUR'); D(k.cloth, 'CLOTH');
  const head = def.map((d) => `#define ${d}\n`).join('');
  const own = { tA: { value: t.map }, tN: { value: t.normalMap }, tR: { value: t.roughnessMap }, uK: { value: new THREE.Vector4(k.scale || 1, k.texAmt ?? 0.7, k.nrm ?? 0.8, k.roughAmt ?? 0.5) }, uF: { value: new THREE.Vector4(k.frost || 0, k.fscale || 5, k.cracks || 0, k.tatter ?? 1) }, uGlow: { value: new THREE.Color(k.glow || 0x6fd8ff) }, uRim: { value: new THREE.Vector3(...(k.rim || [0.02, 0.05, 0.08])) }, uDS: { value: k.dscale || 7 } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, own);
    s.vertexShader = head + s.vertexShader.replace('#include <common>', `#include <common>
attribute float aGlow;attribute float aSway;varying vec3 vBP;varying vec3 vBN;varying float vGl;varying vec2 vQ;uniform float uTime;uniform float uWind;`).replace('#include <begin_vertex>', `#include <begin_vertex>
vBP=position;vBN=normal;vGl=aGlow;vQ=uv;
if(aSway>0.){float a=uTime*2.3+position.y*2.6+position.x*3.1;transformed+=aSway*uWind*vec3(sin(a)+.5*sin(a*2.3+position.z*6.),.35*sin(a*1.7+1.),cos(a*.83)+.5*cos(a*1.9+position.x*7.));}`);
    s.fragmentShader = head + s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vBP;varying vec3 vBN;varying float vGl;varying vec2 vQ;uniform float uTime,uFlash,uDis,uDS,uPower;uniform sampler2D tA,tN,tR;uniform vec4 uK,uF;uniform vec3 uGlow,uRim;${NOISE}
mat3 ftf(vec3 e,vec3 N,vec2 uv){vec3 a=dFdx(e),b=dFdy(e);vec2 s=dFdx(uv),t=dFdy(uv);vec3 bp=cross(b,N),ap=cross(N,a);vec3 T=bp*s.x+ap*t.x,B=bp*s.y+ap*t.y;float d=max(dot(T,T),dot(B,B));float c=d==0.?0.:inversesqrt(d);return mat3(T*c,B*c,N);}
float fEdge=0.;float fFrost=0.;`).replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
if(uDis>0.){float n=fnf(vBP*uDS)*.75+fn3(vBP*uDS*3.7)*.25;n=clamp((n-.18)/.64,0.,1.);float c=uDis*1.12-.06;if(n<c)discard;fEdge=smoothstep(.13,0.,n-c);}`)
      .replace('#include <map_fragment>', `
#ifdef TRI
vec3 tw=pow(abs(normalize(vBN)),vec3(5.));tw/=(tw.x+tw.y+tw.z);vec3 tq=vBP*uK.x;vec2 qx=tq.zy,qy=tq.xz,qz=tq.xy;
vec3 tc=texture2D(tA,qx).rgb*tw.x+texture2D(tA,qy).rgb*tw.y+texture2D(tA,qz).rgb*tw.z;vec3 av=textureLod(tA,vec2(.5),10.).rgb;
diffuseColor.rgb*=mix(vec3(1.),clamp(tc/max(av,vec3(.015)),0.,2.4),uK.y);
#else
vec4 fm=texture2D(map,vQ);diffuseColor*=vec4(fm.rgb*1.35,fm.a);
#endif
#ifdef CLOTH
{float n=fnf(vec3(vBP.x*7.,vBP.y*2.,vBP.z*7.)),n2=fnf(vBP*vec3(26.,8.,26.));float e=smoothstep(.55,1.,vQ.y)*uF.w;if(n*.7+n2*.3<e*.72)discard;diffuseColor.a*=1.-e*.75;}
#endif`)
      .replace('#include <color_fragment>', `#include <color_fragment>
#ifndef ICE
diffuseColor.rgb=min(diffuseColor.rgb*1.55,vec3(.9));
#endif
#ifdef FROST
float fz=fnf(vBP*uF.y)*.5+fn3(vBP*uF.y*4.3)*.2+fn3(vBP*uF.y*13.)*.2+normalize(vBN).y*.2;fFrost=smoothstep(.55,.66,fz)*uF.x*(.45+.55*fn3(vBP*uF.y*31.));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.52,.62),fFrost);
#endif`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor=roughness;
#ifdef TRI
float rr=texture2D(tR,qx).g*tw.x+texture2D(tR,qy).g*tw.y+texture2D(tR,qz).g*tw.z;roughnessFactor=clamp(roughnessFactor+(rr-textureLod(tR,vec2(.5),10.).g)*uK.w,.06,1.);
#endif
roughnessFactor=mix(roughnessFactor,.82,fFrost);`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=metalness*(1.-fFrost);')
      .replace('#include <normal_fragment_maps>', `
#ifdef TRI
{vec3 e=-vViewPosition;vec3 a=texture2D(tN,qx).xyz*2.-1.,b=texture2D(tN,qy).xyz*2.-1.,c=texture2D(tN,qz).xyz*2.-1.;a.xy*=uK.z;b.xy*=uK.z;c.xy*=uK.z;normal=normalize((ftf(e,normal,qx)*a)*tw.x+(ftf(e,normal,qy)*b)*tw.y+(ftf(e,normal,qz)*c)*tw.z);}
#endif`)
      .replace('#include <emissivemap_fragment>', `
#ifdef FUR
normal*=faceDirection;float fr=pow(1.-min(abs(dot(normalize(vViewPosition),normal)),1.),3.)*.6;
#else
float fr=pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),3.);
#endif
totalEmissiveRadiance+=uGlow*vGl*uPower+uRim*fr*3.;
#ifndef ICE
totalEmissiveRadiance+=diffuseColor.rgb*vec3(.10,.13,.17); // moonlit fill so silhouettes read at night
#endif
#ifdef ICE
{float v=fnf(vBP*3.1+normal*.35);float vein=1.-smoothstep(0.,.06,abs(v-.5));totalEmissiveRadiance+=uGlow*(.035+.10*v*v+.10*vein)*(1.-.5*fr)*(.6+.4*uPower)+vec3(.10,.16,.2)*fr;diffuseColor.rgb*=.75+.5*v;}
#endif
#ifdef CRACKS
{vec3 q=vBP*1.45+vec3(fn3(vBP*2.7),fn3(vBP*2.7+9.),fn3(vBP*2.7+17.))*.75;float a=abs(fn3(q)-.5),b=abs(fn3(q*2.1+4.)-.5);float mk=smoothstep(.46,.66,fnf(vBP*.8+3.));float l=(smoothstep(.030,.004,a)+.7*smoothstep(.022,.003,b)*smoothstep(.12,.02,a))*mk;float h=smoothstep(.16,.0,a)*mk;diffuseColor.rgb*=1.-.55*smoothstep(.07,.02,a)*mk;totalEmissiveRadiance+=uGlow*uF.z*(l*1.5+h*h*.12)*uPower*(.8+.2*sin(uTime*1.7+vBP.y*1.5));}
#endif
totalEmissiveRadiance+=vec3(.75,.9,1.)*uFlash*(.26+.9*fr)+vec3(.35,.85,1.)*fEdge*fEdge*4.;`);
  };
  m.customProgramCacheKey = () => 'frost:' + def.join(); return m;
}

/* ───────────────────────────── rig runtime ───────────────────────────── */
const Q = () => new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _m = new THREE.Matrix4(), _x = V(), _y = V(), _z = V(), _q = Q(), _q2 = Q();
/** orientation whose X axis is d and whose Y axis lies toward p */
function basisQ(out, d, p) { _x.copy(d).normalize(); _y.copy(p).addScaledVector(_x, -p.dot(_x)); if (_y.lengthSq() < 1e-8) _y.set(_x.y, _x.z, _x.x).addScaledVector(_x, -(_x.y * _x.x + _x.z * _x.y + _x.x * _x.z)); _y.normalize(); _z.crossVectors(_x, _y); return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z)); }
const EASE = { s: (t) => t * t * (3 - 2 * t), i: (t) => t * t * t, o: (t) => 1 - (1 - t) ** 3, l: (t) => t, b: (t) => { const c = 1.9, u = t - 1; return 1 + (c + 1) * u * u * u + c * u * u; } };
/** keys: [[time, ease, {chan:[x,y,z]}], ...] -> per-channel curves */
function compile(a) { const m = new Map(); for (const [t, e, p] of a.keys) for (const c in p) { if (!m.has(c)) m.set(c, []); m.get(c).push({ t, e: EASE[e], v: p[c] }); } return { ...a, curves: [...m].map(([name, k]) => ({ name, k })) }; }

class Limb {
  constructor(sk, d) {
    Object.assign(this, d); const P = V(...sk.at(d.up)), M = V(...sk.at(d.lo)), T = V(...sk.at(d.end)); this.iu = sk.id(d.up); this.il = sk.id(d.lo); this.ie = sk.id(d.end); this.it = d.toe ? sk.id(d.toe) : -1;
    this.l1 = P.distanceTo(M); this.l2 = M.distanceTo(T); this.rest = T.clone(); this.pole = V(...d.pole); this.bend = V();
    const n = T.clone().sub(P).normalize(), b = M.clone().sub(P); b.addScaledVector(n, -b.dot(n)); if (b.length() < this.l1 * 0.03) b.copy(this.pole); this.r1 = basisQ(Q(), M.clone().sub(P), b).invert(); this.r2 = basisQ(Q(), T.clone().sub(M), b).invert(); if (d.toe) { this.toe0 = V(...sk.at(d.toe)); this.toeOff = this.toe0.clone().sub(T); }
    this.mid = V(); this.t = V(); this.n = V(); this.wu = Q(); this.wl = Q();
  }
  /** P joint, T target, pole vector (all rig space): fills wu, wl world rotations */
  solve(P, T, pole) {
    const n = this.n.subVectors(T, P); let D = n.length() || 1e-4; n.divideScalar(D); D = clamp(D, Math.abs(this.l1 - this.l2) + 1e-3, (this.l1 + this.l2) * 0.998); this.t.copy(P).addScaledVector(n, D);
    const b = this.bend.copy(pole).addScaledVector(n, -pole.dot(n)); if (b.lengthSq() < 1e-6) b.set(0, 0, 1); b.normalize(); const c = clamp((this.l1 * this.l1 + D * D - this.l2 * this.l2) / (2 * this.l1 * D), -1, 1);
    this.mid.copy(P).addScaledVector(n, c * this.l1).addScaledVector(b, Math.sqrt(1 - c * c) * this.l1);
    basisQ(this.wu, _t1.subVectors(this.mid, P), b).multiply(this.r1); basisQ(this.wl, _t1.subVectors(this.t, this.mid), b).multiply(this.r2);
  }
}
const _t1 = V(), _t2 = V(), _t3 = V(), _t4 = V(), _t5 = V(), _h = V(), _ed = V();

class Creature {
  constructor(G, type, d) {
    this.type = type; this.def = d; this.height = d.height; this.radius = d.radius; this.object = new THREE.Group(); this.object.name = type;
    const sk = (this.sk = d.skel); this.U = { uTime: { value: Math.random() * 50 }, uFlash: { value: 0 }, uDis: { value: 0 }, uWind: { value: 1 }, uPower: { value: 1 } };
    this.bones = sk.names.map((n, i) => { const b = new THREE.Bone(); b.name = n; b.position.set(...sk.off[i]); return b; }); sk.parent.forEach((p, i) => (p < 0 ? this.object : this.bones[p]).add(this.bones[i]));
    const inv = sk.pos.map((p) => new THREE.Matrix4().makeTranslation(-p[0], -p[1], -p[2])); this.skeleton = new THREE.Skeleton(this.bones, inv); this.meshes = [];
    for (const [geo, kind] of d.parts) { const m = new THREE.SkinnedMesh(geo, makeMat(G, this.U, kind)); m.bind(this.skeleton, new THREE.Matrix4()); m.boundingSphere = new THREE.Sphere(V(0, d.height * 0.5, 0), d.height * 1.25); m.castShadow = m.userData.cast = !kind.noShadow; m.receiveShadow = true; m.renderOrder = kind.cloth ? 1 : 0; this.object.add(m); this.meshes.push(m); }
    const N = sk.names.length; this.lq = this.bones.map((b) => b.quaternion); this.wq = sk.names.map(() => Q()); this.wp = sk.names.map(() => V()); this.off = sk.off.map((o) => V(...o));
    this.legs = (d.legs || []).map((l) => new Limb(sk, l)); this.arms = (d.arms || []).map((l) => new Limb(sk, l)); this.byUp = new Map(this.legs.map((l) => [l.iu, l])); this.done = new Set(this.legs.flatMap((q) => [q.iu, q.il, q.ie, q.it]));
    for (const a of this.arms) a.gripInv = basisQ(Q(), V(0, 0, 1), a.rest.clone().sub(V(...sk.at(a.lo)))).invert(); if (d.weapon) d.weapon.inv = basisQ(Q(), V(0, 0, 1), V(0, -1, 0)).invert();
    const names = [...sk.names, 'rt', 'rr', 'hp', 'pw', 'wp', 'wd', 'we', 'lg', 'sh', 'hL', 'hR', 'hLr', 'hRr']; for (const l of d.legs || []) names.push(l.ch, l.ch + 'r');
    this.ch = new Map([...new Set(names)].map((n, i) => [n, i * 3])); this.cur = new Float32Array(this.ch.size * 3); this.tgt = new Float32Array(this.cur.length); this.base = new Float32Array(this.cur.length); this.base[this.ch.get('pw')] = 1;
    for (const c in d.rest || {}) this.base.set(d.rest[c], this.ch.get(c)); this.cur.set(this.base);
    this.legCh = new Set(['rt', 'hp', ...(d.legs || []).flatMap((l) => [l.ch, l.ch + 'r'])]);
    if (!d.acts) { d.acts = {}; for (const k in d.actions) d.acts[k] = compile(d.actions[k]); }
    this.t = Math.random() * 20; this.phase = Math.random(); this.speed = 0; this.want = 0; this.act = null; this.at = 0; this.hitT = 9; this.hitS = 1; this.ext = 0; this.auto = 0; this.lag = 0; this.lagV = 0; this.yaw0 = null; this.turn = 0; this.mv = 0; this.N = N;
    const mz = (p) => { if (!p) return null; const o = new THREE.Object3D(); o.position.set(...sub(p[1], sk.at(p[0]))); this.bones[sk.id(p[0])].add(o); return o; };
    this.muzzle = mz(d.muzzle); this.weaponBase = mz(d.weaponBase); this.weaponTip = mz(d.weaponTip); this.update(1e-3);
  }
  put(n, x, y, z) { const i = this.ch.get(n); this.tgt[i] = x; this.tgt[i + 1] = y; this.tgt[i + 2] = z; }
  inc(n, x, y, z) { const i = this.ch.get(n); this.tgt[i] += x; this.tgt[i + 1] += y; this.tgt[i + 2] += z; }
  get(n, v) { const i = this.ch.get(n); return v.set(this.cur[i], this.cur[i + 1], this.cur[i + 2]); }
  play(action, duration = 0.8) {
    if (action === 'hit') { this.hitT = 0; this.hitD = clamp(duration, 0.25, 0.6); this.hitS = Math.random() < 0.5 ? -1 : 1; return; }
    if (this.act && this.act.name === 'die' && action !== 'spawn') return;
    const a = this.def.acts[action] || this.def.acts.attack1; this.act = { name: action, a, d: Math.max(0.05, duration) }; this.at = 0; if (action === 'spawn') { this.auto = 1; this.applyDis(); }
  }
  setLocomotion(s) { this.want = Math.max(0, s || 0); }
  hitFlash() { this.U.uFlash.value = 1; }
  setDissolve(k) { this.ext = clamp(k); this.applyDis(); }
  applyDis() { const k = Math.max(this.ext, this.auto); this.U.uDis.value = k; if (this.object.visible !== k < 1) this.object.visible = k < 1; for (const m of this.meshes) { m.castShadow = m.userData.cast && k <= 0; } }
  update(dt) {
    if (!(dt > 0)) return; dt = Math.min(dt, 0.1); this.t += dt; const U = this.U, D = this.def; U.uTime.value += dt; if (U.uFlash.value > 0) U.uFlash.value = Math.max(0, U.uFlash.value - dt / 0.16);
    this.speed = damp(this.speed, this.want, 9, dt); this.mv = smoothstep(0.15, 1.1, this.speed);
    const y = this.object.rotation.y; if (this.yaw0 === null) this.yaw0 = y; const w = clamp(wrapAngle(y - this.yaw0) / dt, -6, 6); this.yaw0 = y; this.turn = damp(this.turn, w, 8, dt);
    const lf = (this.speed * 0.11 - this.lag) * 60 - this.lagV * 7; this.lagV += lf * dt; this.lag = clamp(this.lag + this.lagV * dt, -0.5, 1.1);
    const T = this.tgt; T.set(this.base); D.loco(this, dt);
    let snap = 30; const A = this.act;
    if (A) {
      this.at += dt; const u = Math.min(1, this.at / A.d), hold = A.a.hold; const w = smoothstep(0, 0.1, u) * (hold ? 1 : 1 - smoothstep(0.76, 1, u)), lw = A.a.full ? w : w * (1 - this.mv * 0.92);
      for (const c of A.a.curves) {
        const i = this.ch.get(c.name); if (i === undefined) continue; const k = c.k; let v0 = k[0].v, v1 = v0, f = 0; if (u >= k[k.length - 1].t) v0 = v1 = k[k.length - 1].v; else for (let j = 1; j < k.length; j++) if (u < k[j].t) { if (u >= k[j - 1].t) { v0 = k[j - 1].v; v1 = k[j].v; f = k[j].e((u - k[j - 1].t) / (k[j].t - k[j - 1].t)); } break; }
        const W = this.legCh.has(c.name) ? lw : w; for (let j = 0; j < 3; j++) T[i + j] = lerp(T[i + j], lerp(v0[j], v1[j], f), W);
      }
      snap = clamp(26 / A.d, 26, 60); if (A.name === 'spawn') { this.auto = 1 - smoothstep(0, 0.75, u); this.applyDis(); } if (A.a.shake) { const s = A.a.shake * w * Math.sin(this.t * 47); this.inc(D.headBone || 'head', 0, s, s * 0.6); }
      if (u >= 1 && !hold) { this.act = null; if (this.auto) { this.auto = 0; this.applyDis(); } }
    }
    if (this.hitT < 1) { this.hitT += dt / this.hitD; const k = Math.sin(Math.PI * Math.min(1, this.hitT) ** 0.45) * (D.flinch ?? 1); if (this.hitT < 1) D.onHit ? D.onHit(this, k, this.hitS) : (this.inc('chest', -0.28 * k, 0.32 * k * this.hitS, 0.1 * k * this.hitS), this.inc('neck', -0.2 * k, 0.25 * k * this.hitS, 0), this.inc('head', -0.15 * k, 0.2 * k * this.hitS, 0.15 * k)); }
    const C = this.cur, f = 1 - Math.exp(-snap * dt); for (let i = 0; i < C.length; i++) C[i] += (T[i] - C[i]) * f; U.uPower.value = C[this.ch.get('pw')];
    this.solve();
  }
  solve() {
    const { sk, lq, wq, wp, cur: C } = this, D = this.def, par = sk.parent;
    for (let i = 0; i < this.N; i++) {
      const p = par[i], b = this.bones[i].position; b.copy(this.off[i]);
      if (i === 0) { b.add(this.get('rt', _t1)); this.get('rr', _t1); lq[0].setFromEuler(_e.set(_t1.x, _t1.y, _t1.z)); wp[0].copy(b); wq[0].copy(lq[0]); continue; }
      if (i === 1) b.add(this.get('hp', _t1));
      if (D.placed && D.placed.has(i)) { D.place(this, i, b, lq[i]); wq[i].multiplyQuaternions(wq[p], lq[i]); wp[i].copy(b).applyQuaternion(wq[p]).add(wp[p]); continue; }
      const L = this.done && this.done.has(i); if (!L) lq[i].setFromEuler(_e.set(C[i * 3], C[i * 3 + 1], C[i * 3 + 2]));
      wp[i].copy(b).applyQuaternion(wq[p]).add(wp[p]); const leg = this.byUp.get(i); if (leg) this.leg(leg, i, p); else wq[i].multiplyQuaternions(wq[p], lq[i]);
    }
    if (this.arms.length) this.solveArms();
  }
  fix(i, world) { wsafe(this.lq[i].copy(this.wq[this.sk.parent[i]]).invert().multiply(world)); this.wq[i].copy(world); }
  kids(i) { for (let k = i + 1; k < this.N; k++) { const p = this.sk.parent[k]; if (this.done.has(k)) continue; this.wp[k].copy(this.bones[k].position).applyQuaternion(this.wq[p]).add(this.wp[p]); this.wq[k].multiplyQuaternions(this.wq[p], this.lq[k]); } }
  leg(l, i, p) {
    const r = this.get(l.ch + 'r', _t2), T = _t3, w0 = this.wq[0]; let endQ;
    if (l.toe) { // digitigrade: paw target, metapodial pitch
      endQ = _q2.setFromEuler(_e.set(r.x, 0, r.z)); T.copy(l.toeOff).applyQuaternion(endQ); const o = this.get(l.ch, _t4); T.set(l.toe0.x + o.x - T.x, l.toe0.y + o.y - T.y, l.toe0.z + o.z - T.z);
    } else { endQ = _q2.setFromEuler(_e.set(r.x, r.y, r.z)); T.copy(l.rest).add(this.get(l.ch, _t4)); if (r.x > 0) { T.y += Math.sin(r.x) * l.ball; T.z += (1 - Math.cos(r.x)) * l.ball; } }
    T.applyQuaternion(w0).add(this.wp[0]); _t4.copy(l.pole); if (!l.toe) _t4.applyAxisAngle(_yAx, r.y * 0.8); _t4.applyQuaternion(w0); if (!l.toe) _t4.lerp(_t5.set(0, 0.0, 1).applyQuaternion(this.wq[p]), 0.3);
    const eq = this.eq || (this.eq = Q()); eq.copy(w0).multiply(endQ); const ry = r.y; l.solve(this.wp[i], T, _t4); this.fix(i, l.wu); this.wp[l.il].copy(l.mid); this.fix(l.il, l.wl); this.wp[l.ie].copy(l.t); this.fix(l.ie, eq);
    if (l.toe) { this.wp[l.it].copy(l.toeOff).applyQuaternion(eq).add(l.t); _q.setFromEuler(_e.set(ry, 0, 0)); eq.copy(w0).multiply(_q); this.fix(l.it, eq); }
  }
  solveArms() {
    const D = this.def, W = D.weapon, ch = this.sk.id('chest'), cq = this.wq[ch], cp = this.wp[ch], [aL, aR] = this.arms;
    if (W) {
      const iw = this.sk.id('weapon'), tp = W.tip, pos = _w1; this.get('wp', pos).applyQuaternion(cq).add(cp); const h = this.get('wd', _h).normalize().applyQuaternion(cq), e = this.get('we', _ed).applyQuaternion(cq);
      const pR = this.wp[aR.iu], reach = (aR.l1 + aR.l2) * 0.985 + W.hand * 0.5, d = _t1.subVectors(pos, pR); if (d.length() > reach) pos.copy(pR).addScaledVector(d.normalize(), reach);
      if (pos.y + h.y * tp[0] < tp[1]) { const y = clamp((tp[1] - pos.y) / tp[0], -0.98, 0.9), q = Math.sqrt((1 - y * y) / Math.max(1e-4, h.x * h.x + h.z * h.z)); h.set(h.x * q, y, h.z * q); } // keep the head out of the ground
      basisQ(_q, h, e).multiply(W.inv); const wq = this.wwq || (this.wwq = Q()); wq.copy(_q); this.bones[iw].position.copy(pos).sub(cp).applyQuaternion(_q2.copy(cq).invert()); this.wp[iw].copy(pos); this.fix(iw, wq);
      this.gripArm(aR, pos, h, cq, 1, null);
      const g = this.get('lg', _t5); const gw = clamp(g.x), sL = this.wp[aL.iu]; let best = 0, bd = 1e9; const rl = (aL.l1 + aL.l2) * 0.97; for (let k = 0; k <= 6; k++) { const s = lerp(W.slide[0], W.slide[1], k / 6), q = _t1.copy(pos).addScaledVector(h, -s).distanceTo(sL), c = Math.max(0, q - rl) * 10 + Math.abs(s - (g.y || W.slide[1])) * 0.3; if (c < bd) { bd = c; best = s; } }
      const gp = _w2.copy(pos).addScaledVector(h, -best); this.freeArm(aL, 'hL', 'hLr', cq, cp); if (gw > 0.01) { _w3.copy(aL.t); this.gripArm(aL, gp, h, cq, gw, _w3); }
    } else { this.freeArm(aL, 'hL', 'hLr', cq, cp); this.freeArm(aR, 'hR', 'hRr', cq, cp); }
  }
  armPole(a, cq) { return _t4.set(...a.pole).applyQuaternion(cq); }
  gripArm(a, grip, h, cq, w, free) {
    const D = this.def, P = this.wp[a.iu], hd = _w4.subVectors(grip, P).normalize(), T = _w5; const hq = this.hq || (this.hq = Q()), wq0 = this.hq0 || (this.hq0 = Q()); if (free) wq0.copy(this.wq[a.ie]);
    for (let k = 0; k < 3; k++) { _t1.copy(hd).addScaledVector(h, -hd.dot(h)).normalize(); hd.lerp(_t1, 0.75).normalize(); T.copy(grip).addScaledVector(_t1, -D.weapon.hand); if (free) T.lerpVectors(free, T, w); a.solve(P, T, _t4.fromArray(a.poleA).applyQuaternion(cq)); hd.subVectors(a.t, a.mid).normalize(); }
    this.fix(a.iu, a.wu); this.wp[a.il].copy(a.mid); this.fix(a.il, a.wl); this.wp[a.ie].copy(a.t);
    basisQ(hq, h, hd).multiply(a.gripInv); if (free) hq.slerpQuaternions(wq0, hq, w); this.fix(a.ie, hq); this.kids(a.ie);
  }
  freeArm(a, c, cr, cq, cp) {
    const T = this.get(c, _w5).applyQuaternion(cq).add(cp); a.solve(this.wp[a.iu], T, _t4.fromArray(a.poleA).applyQuaternion(cq)); this.fix(a.iu, a.wu); this.wp[a.il].copy(a.mid); this.fix(a.il, a.wl); this.wp[a.ie].copy(a.t);
    const r = this.get(cr, _t1), hq = this.hq || (this.hq = Q()); hq.copy(a.wl).multiply(_q.setFromEuler(_e.set(r.x, r.y, r.z))); this.fix(a.ie, hq); this.kids(a.ie);
  }
  dispose() { this.object.removeFromParent(); for (const m of this.meshes) m.material.dispose(); this.skeleton.dispose(); }
}
const _yAx = V(0, 1, 0), _w1 = V(), _w2 = V(), _w3 = V(), _w4 = V(), _w5 = V();
const wsafe = (q) => q.normalize();
/** gait: returns foot offset for cycle position f (0..1) */
const _g = { z: 0, y: 0, p: 0 };
function gait(f, st, L, lift) { f -= Math.floor(f); if (f < st) { const q = f / st; _g.z = L * (0.5 - q); _g.y = 0; _g.p = q < 0.18 ? -0.28 * (1 - q / 0.18) : q > 0.62 ? ((q - 0.62) / 0.38) ** 2 * 0.75 : 0; } else { const q = (f - st) / (1 - st), e = q * q * (3 - 2 * q); _g.z = L * (e - 0.5); _g.y = lift * Math.sin(Math.PI * q) ** 1.2; _g.p = lerp(0.75, -0.28, smoothstep(0, 0.9, q)); } return _g; }

/* ───────────────────────────── shared sculpt helpers ───────────────────────────── */
/** scatter textured fur cards over a sculpted range. flow(p,n)->dir, size(p,n)->[w,l]|null, color(p,n,rand) */
function furCards(src, rg, out, count, seed, flow, size, color) {
  const R = rng(seed), P = src.p, N = src.n, areas = [], tri = []; let tot = 0;
  for (let i = rg.i0; i < rg.i1; i += 3) { const a = src.ix[i] * 3, b = src.ix[i + 1] * 3, c = src.ix[i + 2] * 3, A = [P[a], P[a + 1], P[a + 2]]; const s = size(A, [N[a], N[a + 1], N[a + 2]]); if (!s) continue; const ar = len(cross(sub([P[b], P[b + 1], P[b + 2]], A), sub([P[c], P[c + 1], P[c + 2]], A))) * (s[2] || 1); tot += ar; areas.push(tot); tri.push(i); }
  for (let k = 0; k < count; k++) {
    const r = R() * tot; let lo = 0, hi = areas.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; areas[m] < r ? (lo = m + 1) : (hi = m); }
    const v = src.ix[tri[lo] + Math.floor(R() * 3)], j = src.ix[tri[lo] + Math.floor(R() * 3)], f = R(), g3 = (a) => [lerp(a[v * 3], a[j * 3], f), lerp(a[v * 3 + 1], a[j * 3 + 1], f), lerp(a[v * 3 + 2], a[j * 3 + 2], f)];
    const p = g3(P), n = nrm(g3(N)), s = size(p, n) || [0.05, 0.06]; let d = flow(p, n); d = nrm(add(d, n, -dot(d, n))); let side = nrm(cross(n, d)); side = nrm(add(side, n, (R() - 0.5) * 0.9)); d = nrm(add(d, side, (R() - 0.5) * 0.5));
    const L = s[1] * (0.75 + R() * 0.5), w = s[0] * (0.8 + R() * 0.4), c = color(p, n, R()), sk = [0, 1, 2, 3].map((q) => [src.si[v * 4 + q], src.sw[v * 4 + q]]).filter((q) => q[1] > 0), u0 = R() < 0.5 ? 0 : 0.5, v0 = out.count, lift = s[3] ?? 0.32;
    for (let q = 0; q < 3; q++) { const t = q / 2, c0 = add(add(add(p, n, -0.008), d, L * t), n, L * lift * (t - t * t * 0.55)); const nn = nrm(add(add(n, d, 0.25 * t), side, 0)); for (let e = 0; e < 2; e++) out.vert(add(c0, side, (e - 0.5) * w), nrm(add(nn, side, (e - 0.5) * 0.5)), mulc(c, 0.5 + 0.62 * t), sk, 0, 0, u0 + e * 0.5, 1 - t); }
    for (let q = 0; q < 2; q++) { const a = v0 + q * 2; out.ix.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  }
}
const iceKind = { ice: 1, tex: 'ice', scale: 1.2, texAmt: 0.35, rough: 0.16, roughAmt: 0.3, nrm: 0.35, env: 1.5, glow: 0x4fb4ff };
const cache = {};
const once = (k, f) => cache[k] || (cache[k] = f());

/* ───────────────────────────── DIRE WOLF ───────────────────────────── */
function wolfDef() {
  const sk = new Skel(withR([
    ['root', null, [0, 0, 0]], ['hips', 'root', [0, 0.98, -0.44]], ['spine', 'hips', [0, 1.0, -0.12]], ['chest', 'spine', [0, 0.98, 0.2]], ['neck', 'chest', [0, 1.06, 0.46]], ['neck2', 'neck', [0, 1.2, 0.64]], ['head', 'neck2', [0, 1.31, 0.8]], ['jaw', 'head', [0, 1.265, 0.88]], ['earL', 'head', [0.07, 1.42, 0.82]],
    ['tail1', 'hips', [0, 1.02, -0.68]], ['tail2', 'tail1', [0, 0.9, -0.88]], ['tail3', 'tail2', [0, 0.72, -1.02]], ['tail4', 'tail3', [0, 0.53, -1.1]],
    ['scapL', 'chest', [0.1, 1.12, 0.26]], ['humL', 'scapL', [0.155, 0.84, 0.44]], ['radL', 'humL', [0.165, 0.62, 0.29]], ['metL', 'radL', [0.155, 0.235, 0.33]], ['pawL', 'metL', [0.155, 0.075, 0.375]],
    ['femL', 'hips', [0.12, 0.92, -0.5]], ['tibL', 'femL', [0.15, 0.62, -0.32]], ['tarL', 'tibL', [0.14, 0.34, -0.64]], ['toeL', 'tarL', [0.14, 0.075, -0.56]],
  ]));
  const A = (n) => sk.at(n), S = both([
    { b: 'scapL', a: [0.1, 1.08, 0.24], e: [0.15, 0.86, 0.42], r: 0.075, r2: 0.085, s: [0.7, 1, 1], k: 0.06 }, { b: 'humL', a: A('humL'), e: A('radL'), r: 0.1, r2: 0.074, s: [0.8, 1, 1], k: 0.05 }, { b: 'humL', a: [0.16, 0.8, 0.28], e: [0.165, 0.64, 0.26], r: 0.07, r2: 0.045, s: [0.7, 1, 1], k: 0.05 },
    { b: 'radL', a: [0.166, 0.63, 0.29], e: [0.158, 0.42, 0.315], r: 0.07, r2: 0.05, k: 0.04 }, { b: 'radL', a: [0.158, 0.42, 0.315], e: A('metL'), r: 0.05, r2: 0.046, k: 0.03 }, { b: 'metL', a: A('metL'), e: [0.155, 0.1, 0.36], r: 0.047, r2: 0.046, k: 0.03 },
    { b: 'pawL', a: [0.155, 0.055, 0.36], e: [0.155, 0.048, 0.41], r: 0.055, r2: 0.053, s: [1.1, 0.85, 1], k: 0.03 }, ...[-0.036, -0.012, 0.012, 0.036].map((x, i) => ({ b: 'pawL', a: [0.155 + x, 0.048, 0.42], e: [0.155 + x * 1.25, 0.03, 0.452 + (i % 3 ? 0.016 : 0)], r: 0.025, r2: 0.02, k: 0.012 })),
    { b: 'femL', a: [0.1, 0.93, -0.5], e: [0.145, 0.66, -0.36], r: 0.155, r2: 0.1, s: [0.72, 1, 1], k: 0.07 }, { b: 'femL', a: [0.11, 0.88, -0.6], e: [0.14, 0.62, -0.46], r: 0.105, r2: 0.07, s: [0.7, 1, 1], k: 0.06 }, { b: 'tibL', a: [0.15, 0.63, -0.33], e: [0.145, 0.45, -0.53], r: 0.088, r2: 0.052, s: [0.85, 1, 1], k: 0.05 }, { b: 'tibL', a: [0.145, 0.45, -0.53], e: A('tarL'), r: 0.05, r2: 0.043, k: 0.03 },
    { b: 'tarL', a: [0.14, 0.355, -0.655], e: [0.14, 0.1, -0.575], r: 0.044, r2: 0.044, k: 0.03 }, { b: 'toeL', a: [0.14, 0.055, -0.575], e: [0.14, 0.048, -0.53], r: 0.052, r2: 0.05, s: [1.1, 0.85, 1], k: 0.03 }, ...[-0.034, -0.011, 0.011, 0.034].map((x, i) => ({ b: 'toeL', a: [0.14 + x, 0.046, -0.52], e: [0.14 + x * 1.25, 0.029, -0.487 + (i % 3 ? 0.015 : 0)], r: 0.024, r2: 0.019, k: 0.012 })),
  ]);
  const mid = [
    { b: 'chest', a: [0, 0.93, 0.3], e: [0, 0.94, 0.02], r: 0.205, r2: 0.2, s: [0.86, 1.08, 1], k: 0.08 }, { b: 'chest', a: [0, 0.8, 0.4], e: [0, 0.75, 0.1], r: 0.13, r2: 0.105, k: 0.1 }, { b: 'spine', a: [0, 0.96, 0.02], e: [0, 0.99, -0.25], r: 0.185, r2: 0.145, s: [0.86, 1.05, 1], k: 0.09 }, { b: 'hips', a: [0, 0.98, -0.3], e: [0, 0.98, -0.56], r: 0.15, r2: 0.13, s: [0.95, 1, 1], k: 0.08 }, { b: 'chest', a: [0, 1.13, 0.32], e: [0, 1.12, 0.0], r: 0.085, r2: 0.05, k: 0.08 },
    { b: 'neck', a: [0, 1.0, 0.42], e: [0, 1.17, 0.62], r: 0.165, r2: 0.135, s: [0.88, 1.1, 1], k: 0.09 }, { b: 'neck2', a: [0, 1.17, 0.62], e: [0, 1.28, 0.77], r: 0.135, r2: 0.105, s: [0.92, 1.1, 1], k: 0.07 },
    { b: 'tail1', a: [0, 1.01, -0.64], e: A('tail2'), r: 0.055, r2: 0.05, k: 0.05 }, { b: 'tail2', a: A('tail2'), e: A('tail3'), r: 0.05, r2: 0.045, k: 0.03 }, { b: 'tail3', a: A('tail3'), e: A('tail4'), r: 0.045, r2: 0.035, k: 0.03 }, { b: 'tail4', a: A('tail4'), e: [0, 0.4, -1.13], r: 0.035, r2: 0.015, k: 0.03 },
  ];
  const dark = hex(0x363c45), grey = hex(0x6d767f), pale = hex(0xa9b1b8), skin = hex(0x14161a);
  const coat = (p, n, v = 0) => { const back = smoothstep(0.86, 1.14, p[1] + n[1] * 0.08 + 0.1 * noise3(p[0] * 5, p[1] * 5, p[2] * 5)); let c = mixc(pale, grey, smoothstep(0.5, 0.92, p[1] + 0.12 * noise3(p[0] * 7, p[1] * 6, p[2] * 6))); c = mixc(c, dark, back); if (p[1] < 0.55) c = mixc(c, mulc(grey, 0.75), 0.7); return mulc(c, 0.9 + v * 0.22); };
  const body = new Build(sk), fur = new Build(sk), ice = new Build(sk);
  const rg = body.sculpt(mid.concat(S), { cell: 0.034, tau: 0.035, keep: 0.3, color: grey, disp: (x, y, z) => 0.008 * noise3(x * 14, y * 9, z * 9), paint: (c, p, n) => (p[1] < 0.045 ? mulc(skin, 1.4) : mulc(coat(p, n, 0.4), p[1] > 0.6 ? 0.62 : 0.8)) });
  for (const s of [1, -1]) for (const [x0, z0, b] of [[0.155, 0.45, 'paw'], [0.14, -0.488, 'toe']]) for (const x of [-0.044, -0.015, 0.015, 0.044]) body.tube([[s * (x0 + x), 0.036, z0 + (Math.abs(x) < 0.03 ? 0.018 : 0)], [s * (x0 + x * 1.1), 0.03, z0 + 0.034], [s * (x0 + x * 1.15), 0.006, z0 + 0.052]], [0.009, 0.007, 0.001], { sides: 4, skin: b + (s > 0 ? 'L' : 'R'), color: hex(0x22262b) });
  // head: finer sculpt
  const HS = 1.17, hc = [0, 1.34, 0.86], H = (x, y, z) => [x * HS, hc[1] + y * HS, hc[2] + z * HS];
  const hp = both([{ b: 'head', a: H(0.05, 0.03, 0.03), e: H(0.045, 0.045, 0.1), r: 0.042, r2: 0.022, k: 0.03 }, { b: 'head', a: H(0.075, -0.025, 0.0), e: H(0.056, -0.03, 0.11), r: 0.074, r2: 0.04, k: 0.04 }, { b: 'head', a: H(0.03, 0.045, 0.118), e: H(0.08, 0.06, 0.082), r: 0.02, r2: 0.017, k: 0.012 }, { b: 'head', a: H(0.03, -0.028, 0.16), e: H(0.026, -0.034, 0.262), r: 0.042, r2: 0.032, k: 0.022 }]).concat([
    { b: 'head', a: H(0, 0.02, -0.04), e: H(0, 0.018, 0.05), r: 0.108, r2: 0.085, k: 0.05 }, { b: 'head', a: H(0, 0.02, 0.08), e: H(0, -0.002, 0.262), r: 0.058, r2: 0.036, s: [0.92, 1, 1], k: 0.03 }, { b: 'head', a: H(0, 0.012, 0.285), r: 0.027, s: [1.1, 0.85, 0.9], k: 0.01, c: skin },
    { cut: 1, a: H(0.0545, 0.028, 0.118), r: 0.017, k: 0.012 }, { cut: 1, a: H(-0.0545, 0.028, 0.118), r: 0.017, k: 0.012 }, { cut: 1, a: H(0.013, 0.01, 0.311), r: 0.006, k: 0.005 }, { cut: 1, a: H(-0.013, 0.01, 0.311), r: 0.006, k: 0.005 },
    { b: 'jaw', a: H(0, -0.075, 0.02), e: H(0, -0.088, 0.13), r: 0.045, r2: 0.032, s: [1.15, 0.8, 1], k: 0.02 }, { b: 'jaw', a: H(0, -0.086, 0.12), e: H(0, -0.082, 0.24), r: 0.035, r2: 0.025, s: [1.15, 0.75, 1], k: 0.02 }]).map((q) => ({ ...q, r: q.r * HS, r2: (q.r2 ?? q.r) * HS, k: q.k * HS }));
  const face = (c, p, n) => { const z = (p[2] - hc[2]) / HS, y = (p[1] - hc[1]) / HS; if (c[0] < 0.03 && z > 0.26) return c; let k = mixc(pale, dark, smoothstep(-0.035, 0.05, y + 0.018 * noise3(p[0] * 30, y * 30, z * 20))); k = mixc(k, grey, 0.25); k = mixc(skin, k, smoothstep(0.026, 0.04, Math.hypot(p[0] / HS, y - 0.012, z - 0.292))); const e = Math.hypot(Math.abs(p[0]) / HS - 0.052, y - 0.03, (z - 0.105) * 0.8); k = mixc(skin, k, smoothstep(0.018, 0.036, e)); if (y < -0.043 && y > -0.078 && z > 0.05) k = hex(0x140a0c); return k; };
  const hr = body.sculpt(hp, { cell: 0.0135, tau: 0.012, keep: 0.36, color: grey, paint: face });
  for (const s of [1, -1]) {
    body.ball(H(s * 0.05, 0.029, 0.113), 0.0125 * HS, { nu: 7, nv: 5, skin: 'head', color: hex(0x1a4a60), glow: () => 1.5 });
    const e = s > 0 ? 'earL' : 'earR', tip = H(s * 0.098, 0.205, -0.02), bs = H(s * 0.066, 0.075, -0.03); // ears: curled shells
    body.patch(6, 5, (u, v) => { const a = (u - 0.5) * 3.6, w = 0.062 * (1 - v ** 1.6) ** 0.8 + 0.002, c = lp(bs, tip, v); return add(c, [s * Math.sin(a) * w, -Math.abs(a) * 0.004, -Math.cos(a) * w * 0.75 + 0.012]); }, { skin: e, colorFn: (p, u, v) => mixc(dark, mulc(dark, 0.6), v), out: add(lp(bs, tip, 0.5), [0, 0, 0.05]) });
    body.patch(4, 4, (u, v) => { const a = (u - 0.5) * 3.6, w = 0.062 * (1 - v ** 1.6) ** 0.8 + 0.002, c = lp(bs, tip, v); return add(c, [s * Math.sin(a) * w, -Math.abs(a) * 0.004, -Math.cos(a) * w * 0.35 + 0.012]); }, { skin: e, colorFn: (p, u, v) => mixc(hex(0x4a4346), mulc(dark, 0.7), v), out: add(lp(bs, tip, 0.5), [0, 0, -0.3]) });
    const T = (x, y, z, l, r, b, dn) => body.tube([H(s * x, y, z), H(s * (x + 0.002), y + dn * l * 0.55, z + 0.005), H(s * x, y + dn * l, z - 0.002)], [r * HS, r * 0.8, 0.0008], { sides: 4, cap: false, skin: b, color: hex(0xd9d2bd) });
    T(0.03, -0.05, 0.27, 0.054, 0.009, 'head', -1); T(0.012, -0.055, 0.288, 0.02, 0.005, 'head', -1); for (let i = 0; i < 5; i++) T(0.036 + i * 0.0035, -0.056, 0.238 - i * 0.03, 0.024 + (i === 3 ? 0.012 : 0), 0.0075, 'head', -1);
    T(0.024, -0.07, 0.25, 0.042, 0.008, 'jaw', 1); for (let i = 0; i < 4; i++) T(0.028 + i * 0.003, -0.07, 0.21 - i * 0.03, 0.02, 0.0065, 'jaw', 1);
  }
  body.tube([H(0, -0.068, 0.05), H(0, -0.064, 0.16), H(0, -0.062, 0.215)], [0.024, 0.022, 0.01], { sides: 6, skin: 'jaw', color: hex(0x5a2329) });
  const flow = (p) => (p[2] < -0.62 && p[1] > 0.3 && Math.abs(p[0]) < 0.1 ? [0, -0.7, -0.55] : p[1] < 0.72 ? [p[0] * 0.5, -1, -0.45] : [p[0] * 0.6, -0.28 - Math.max(0, 1 - p[1]) * 0.6, -1]);
  furCards(body, rg, fur, 960, 5, flow, (p, n) => {
    const x = Math.abs(p[0]); if (p[1] < 0.17 && p[2] > -0.9) return null; if (x < 0.075 && p[2] < -0.66) return [0.085, 0.17, 2.4, 0.42]; // tail brush
    if (p[2] > 0.34 && p[1] > 0.72) return [0.1, 0.17, 1.5, 0.42]; if (p[1] > 1.06) return [0.085, 0.14, 1.5, 0.5]; if (p[1] < 0.56) return [0.055, 0.075, 0.7, 0.22]; if (n[1] < -0.5) return [0.08, 0.12, 0.8, 0.35]; return [0.085, 0.115, 1, 0.3]; }, (p, n, r) => mulc(coat(p, n, r), 1.25));
  furCards(body, hr, fur, 200, 9, (p) => [p[0] * 14, -0.5, -0.8], (p) => { const z = (p[2] - hc[2]) / HS, y = (p[1] - hc[1]) / HS; if (z > 0.09 || y < -0.09) return null; return [z < 0.05 ? 0.07 : 0.04, z < 0.05 && y < 0.03 ? 0.13 : z < 0.05 ? 0.08 : 0.04, z < 0.05 ? 1.6 : 1, 0.45]; }, (p, n, r) => mulc(mixc(face(grey, p, n), grey, 0.4), 0.8 + r * 0.4));
  const R = rng(31), spine = [[1.13, 0.5, 'neck'], [1.17, 0.4, 'neck'], [1.17, 0.29, 'chest'], [1.17, 0.18, 'chest'], [1.15, 0.07, 'chest'], [1.13, -0.04, 'spine'], [1.12, -0.15, 'spine'], [1.11, -0.27, 'spine'], [1.1, -0.39, 'hips'], [1.09, -0.5, 'hips']];
  spine.forEach(([y, z, b], i) => { const L = 0.27 * (1 - Math.abs(i - 3) * 0.09); for (let k = 0; k < 3; k++) ice.crystal([(k - 1) * 0.05 + (R() - 0.5) * 0.02, y - 0.05 - Math.abs(k - 1) * 0.02, z + (R() - 0.5) * 0.05], [(k - 1) * 0.55 + (R() - 0.5) * 0.3, 1, -0.75 + (R() - 0.5) * 0.3], L * (k === 1 ? 1 : 0.62) * (0.85 + R() * 0.3), 0.026 * (k === 1 ? 1.1 : 0.8), { skin: b, rnd: R, glow: 0.25 }); });
  for (const s of [1, -1]) for (let i = 0; i < 4; i++) ice.crystal([s * 0.15, 1.02 - i * 0.05, 0.33 - i * 0.05], [s * 1, 0.55 - i * 0.12, -0.8], 0.15 - i * 0.015, 0.02, { skin: 'scap' + (s > 0 ? 'L' : 'R'), rnd: R, glow: 0.2 });
  const P = 0.98, leg = [['foL', 0, 1], ['foR', 0.5, 1], ['hiL', 0.5, 0], ['hiR', 0, 0]], gal = [0.5, 0.62, 0.08, 0.0], wlk = [0.25, 0.75, 0.0, 0.5], trt = [0.5, 1.0, 0.0, 0.5];
  const loco = (m, dt) => {
    const s = m.speed, tr = smoothstep(1.3, 2.4, s), ga = smoothstep(5.0, 6.4, s), T = lerp(lerp(0.95, 0.56, tr), 0.44, ga) / (0.85 + 0.15 * clamp(s / 2, 0.6, 1.6)); if (m.mv > 0.01) m.phase = (m.phase + dt / T) % 1; const f = m.phase, st = lerp(lerp(0.64, 0.45, tr), 0.32, ga), L = Math.min(s * st * T, 0.92), t = m.t, id = 1 - m.mv;
    const br = Math.sin(t * 1.9);
    const roll = Math.sin(TAU * f), g2 = Math.sin(TAU * (f - 0.05)); m.put('hp', 0, -0.03 * m.mv + tr * (1 - ga) * 0.025 * Math.cos(TAU * 2 * f) + ga * 0.075 * Math.sin(TAU * f + 1.2) + br * 0.004 * id - ga * 0.05, 0);
    m.put('hips', ga * 0.2 * g2, 0.05 * roll * m.mv * (1 - ga), 0.03 * roll * m.mv * (1 - ga)); m.put('spine', -ga * 0.24 * Math.sin(TAU * f - 0.4) + 0.02 * br * id, -0.05 * roll * m.mv * (1 - ga) + clamp(m.turn * 0.05, -0.2, 0.2), 0); m.put('chest', -ga * 0.12 * Math.sin(TAU * f - 0.7), clamp(m.turn * 0.05, -0.2, 0.2), 0);
    const low = m.mv * 0.24 + ga * 0.12; m.put('neck', low + ga * 0.14 * Math.sin(TAU * f + 0.4) + 0.03 * br * id + 0.1, clamp(m.turn * 0.06, -0.3, 0.3) + 0.12 * Math.sin(t * 0.5) * id, 0); m.put('neck2', 0.05, clamp(m.turn * 0.06, -0.3, 0.3), 0); m.put('head', -low * 0.8 - ga * 0.1 * Math.sin(TAU * f + 0.4) - 0.06, 0.16 * Math.sin(t * 0.5 + 0.6) * id, 0.06 * Math.sin(t * 0.37) * id);
    m.put('jaw', 0.1 + 0.05 * Math.sin(t * 3.1) + ga * 0.12, 0, 0); const er = 0.12 * Math.max(0, Math.sin(t * 1.3)) ** 8; m.put('earL', -0.25 * m.mv - er, 0, 0); m.put('earR', -0.25 * m.mv, 0, 0);
    m.put('tail1', 0.12 + m.mv * 0.5 + ga * (0.35 + 0.2 * g2), 0.12 * Math.sin(t * 1.4) - m.turn * 0.08, 0); m.put('tail2', m.mv * 0.25 + ga * 0.25 * Math.sin(TAU * f - 0.9), 0.16 * Math.sin(t * 1.4 - 0.7) - m.turn * 0.07, 0); m.put('tail3', m.mv * 0.1 + ga * 0.25 * Math.sin(TAU * f - 1.6), 0.18 * Math.sin(t * 1.4 - 1.4), 0); m.put('tail4', -0.1, 0.2 * Math.sin(t * 1.4 - 2), 0);
    leg.forEach(([c, , fr], i) => { const o = lerp(lerp(wlk[i], trt[i], tr), gal[i], ga), g = gait(f + o, st, L, lerp(0.09, 0.2, tr)); const sw = g.y / 0.2; m.put(c, 0, g.y * m.mv, (g.z + (fr ? 0.03 : 0.02 + ga * 0.06)) * m.mv); const p = g.p * m.mv; fr ? m.put(c + 'r', p * 0.9 + sw * 0.9 * m.mv, Math.max(0, p) * 1.1 + sw * 0.8 * m.mv, 0) : m.put(c + 'r', p * 0.6 + sw * 0.25 * m.mv, Math.max(0, p) * 1.0 + sw * 0.5 * m.mv, 0); if (fr) m.put(c === 'foL' ? 'scapL' : 'scapR', -g.z * m.mv * 0.75, 0, 0); });
  };
  const Z = [0, 0, 0], F = (fz, fy, hz, hy) => ({ foL: [0, fy, fz], foR: [0, fy, fz - 0.05], hiL: [0, hy, hz], hiR: [0, hy, hz - 0.05] });
  const bite = { full: 1, keys: [
    [0, 's', { rt: Z, hp: Z, hips: Z, spine: Z, chest: Z, neck: [0.1, 0, 0], neck2: Z, head: [-0.05, 0, 0], jaw: [0.1, 0, 0], ...F(0, 0, 0, 0), foLr: Z, foRr: Z, hiLr: Z, hiRr: Z, earL: Z, earR: Z, scapL: Z, scapR: Z, tail1: [0.1, 0, 0] }],
    [0.28, 's', { rt: Z, hp: [0, -0.27, -0.24], hips: [0.02, 0, 0], spine: [0.1, 0, 0], chest: [0.12, 0, 0], neck: [0.35, 0, 0], neck2: [0.15, 0, 0], head: [-0.55, 0, 0], jaw: [0.35, 0, 0], earL: [-0.6, 0, 0], earR: [-0.6, 0, 0], ...F(0.12, 0, 0.0, 0), tail1: [0.55, 0, 0] }],
    [0.36, 'l', { rt: Z, hp: [0, -0.25, -0.26], hips: [0.0, 0, 0], ...F(0.12, 0, 0.0, 0), jaw: [0.4, 0, 0], scapL: Z, scapR: Z, foLr: Z, foRr: Z, hiLr: Z, hiRr: Z }],
    [0.49, 'o', { rt: [0, 0.42, 0.55], hp: Z, hips: [-0.3, 0, 0], spine: [-0.06, 0, 0], chest: [-0.05, 0, 0], neck: [0.3, 0, 0], neck2: [0.1, 0, 0], head: [-0.2, 0, 0.1], jaw: [0.78, 0, 0], foL: [0, 0.18, 0.42], foR: [0, 0.1, 0.36], hiL: [0, 0.02, -0.42], hiR: [0, 0.08, -0.38], foLr: [0.5, 0.7, 0], foRr: [0.6, 0.8, 0], hiLr: [0.9, 1.4, 0], hiRr: [0.9, 1.4, 0], scapL: [-0.3, 0, 0], scapR: [-0.3, 0, 0], tail1: [0.9, 0, 0] }],
    [0.56, 'l', { rt: [0, 0.32, 0.68], hips: [-0.05, 0, 0], neck: [0.55, 0, 0], head: [0.05, 0.1, 0.35], jaw: [0.02, 0, 0] }],
    [0.68, 's', { rt: [0, 0, 0.55], hp: [0, -0.16, 0.05], hips: [0.18, 0, 0], neck: [0.5, 0.2, 0], head: [-0.2, 0.15, 0.3], jaw: [0.05, 0, 0], ...F(0.18, 0, 0.1, 0.02), foLr: Z, foRr: Z, hiLr: Z, hiRr: Z, scapL: Z, scapR: Z }],
    [1, 's', { rt: Z, hp: Z, hips: Z, spine: Z, chest: Z, neck: [0.1, 0, 0], neck2: Z, head: [-0.05, 0, 0], jaw: [0.1, 0, 0], ...F(0, 0, 0, 0), earL: Z, earR: Z, tail1: [0.1, 0, 0] }]] };
  const snap = { keys: [[0, 's', { hp: Z, chest: Z, neck: Z, neck2: Z, head: Z, jaw: [0.1, 0, 0], spine: Z, foR: Z, foRr: Z, scapR: Z }], [0.36, 's', { hp: [0, -0.1, -0.2], spine: [0, -0.2, 0], chest: [-0.08, -0.2, 0], neck: [-0.35, -0.35, 0], neck2: [-0.1, -0.3, 0], head: [0.25, -0.15, -0.35], jaw: [0.62, 0, 0], foR: [-0.02, 0.2, 0.12], foRr: [1.2, 1.4, 0], scapR: [-0.2, 0, 0] }], [0.5, 'i', { hp: [0, -0.1, 0.2], spine: [0, 0.12, 0], chest: [0.1, 0.12, 0], neck: [0.4, 0.2, 0], neck2: [0.2, 0.2, 0], head: [-0.4, 0.1, 0.4], jaw: [0.55, 0, 0], foR: [0, 0, 0.24], foRr: Z, scapR: [-0.2, 0, 0] }], [0.56, 'l', { jaw: [0, 0, 0] }], [0.68, 's', { neck: [0.35, -0.2, 0], head: [-0.2, -0.25, -0.35], jaw: [0.04, 0, 0] }], [1, 's', { hp: Z, spine: Z, chest: Z, neck: Z, neck2: Z, head: Z, jaw: [0.1, 0, 0], foR: Z, scapR: Z }]] };
  const howl = { shake: 0.02, headBone: 'head', keys: [[0, 's', { hp: Z, hips: Z, chest: Z, neck: Z, neck2: Z, head: Z, jaw: [0.1, 0, 0] }], [0.2, 's', { hp: [0, -0.08, -0.05], neck: [0.5, 0, 0], neck2: [0.1, 0, 0], head: [0.1, 0, 0], jaw: [0.1, 0, 0] }], [0.45, 's', { hp: [0, -0.05, -0.1], hips: [-0.16, 0, 0], chest: [-0.12, 0, 0], neck: [-0.5, 0, 0], neck2: [-0.25, 0, 0], head: [-0.15, 0, 0], jaw: [0.42, 0, 0], tail1: [-0.2, 0, 0] }], [0.8, 'l', { neck: [-0.5, 0.05, 0], head: [-0.2, 0, 0.05], jaw: [0.4, 0, 0], hips: [-0.16, 0, 0], chest: [-0.12, 0, 0] }], [1, 's', { hp: Z, hips: Z, chest: Z, neck: Z, neck2: Z, head: Z, jaw: [0.1, 0, 0] }]] };
  const wolfG = [[body.geometry(), { tex: 'fur', scale: 3.2, texAmt: 0.6, rough: 0.82, roughAmt: 0.3, nrm: 0.7, glow: 0x7fe0ff, rim: [0.05, 0.08, 0.11] }], [fur.geometry(), { fur: 1, double: 1, rough: 0.78, noShadow: 1, rim: [0.05, 0.08, 0.11] }], [ice.geometry(), iceKind]];
  const L = (s, S) => [{ up: 'hum' + s, lo: 'rad' + s, end: 'met' + s, toe: 'paw' + s, ch: 'fo' + s, pole: [0, -0.1, -1] }, { up: 'fem' + s, lo: 'tib' + s, end: 'tar' + s, toe: 'toe' + s, ch: 'hi' + s, pole: [S * 0.1, 0.1, 1] }];
  return { skel: sk, parts: wolfG, height: 1.45, radius: 0.55, legs: [...L('L', 1), ...L('R', -1)], loco, muzzle: ['head', [0, 1.3, 1.2]], onHit: (m, k, s) => { m.inc('neck', 0.2 * k, 0.45 * k * s, 0); m.inc('head', 0.1 * k, 0.3 * k * s, 0.3 * k * s); m.inc('spine', 0.08 * k, -0.15 * k * s, 0); m.inc('jaw', 0.4 * k, 0, 0); m.inc('hp', 0, -0.05 * k, -0.08 * k); },
    actions: { attack1: bite, attack2: snap, charge: { keys: [[0, 's', { neck: [0.4, 0, 0], head: [-0.4, 0, 0], jaw: [0.4, 0, 0] }], [1, 's', { neck: [0.4, 0, 0], head: [-0.4, 0, 0], jaw: [0.5, 0, 0] }]] }, roar: howl, cast: howl, slam: bite,
      stagger: { full: 1, keys: [[0, 's', { hp: Z, hips: Z, spine: Z, neck: Z, head: Z, jaw: [0.1, 0, 0], rr: Z, ...F(0, 0, 0, 0) }], [0.18, 'o', { rr: [0, 0, 0.12], hp: [0.05, -0.2, -0.16], hips: [0.1, 0.25, 0], spine: [0, -0.3, 0.1], neck: [0.5, -0.4, 0], head: [0.3, -0.3, -0.4], jaw: [0.6, 0, 0], foL: [0.12, 0, 0.12], foR: [0.02, 0.06, 0.05], hiL: [0.08, 0, 0], hiR: [-0.02, 0, 0.05] }], [0.6, 's', { rr: [0, 0, -0.05], hp: [-0.02, -0.17, -0.1], neck: [0.6, 0.15, 0], head: [0.15, 0.25, 0.3], jaw: [0.2, 0, 0] }], [1, 's', { rr: Z, hp: Z, hips: Z, spine: Z, neck: Z, head: Z, jaw: [0.1, 0, 0], ...F(0, 0, 0, 0) }]] },
      spawn: { full: 1, keys: [[0, 's', { rt: [0, 0, 0], hp: [0, -0.45, 0], neck: [0.8, 0, 0], head: [0.3, 0, 0], hips: Z }], [0.55, 's', { hp: [0, -0.1, 0], neck: [0.6, 0, 0], head: [0, 0, 0] }], [0.65, 's', { neck: [0.1, 0, 0.3], head: [-0.2, 0, 0.5] }], [0.75, 's', { neck: [0.1, 0, -0.3], head: [-0.2, 0, -0.5] }], [1, 's', { hp: Z, neck: Z, head: Z, hips: Z }]] },
      die: { hold: 1, full: 1, keys: [[0, 's', { rr: Z, rt: Z, hp: Z, neck: Z, head: Z, jaw: [0.2, 0, 0], ...F(0, 0, 0, 0), spine: Z }], [0.2, 'o', { hp: [0, -0.1, -0.08], neck: [-0.5, 0.3, 0], head: [-0.4, 0, 0.2], jaw: [0.7, 0, 0], rr: [0, 0, -0.1], rt: Z }], [0.62, 'i', { rr: [0, 0, -1.42], rt: [0.42, 0.18, 0], hp: [0, -0.2, 0], neck: [0.25, 0.1, -0.1], neck2: [0, 0, -0.12], head: [0.2, 0.1, -0.1], spine: [0.1, 0, 0], foL: [-0.02, 0.18, 0.28], foR: [0, 0.06, 0.12], hiL: [0, 0.16, -0.02], hiR: [0, 0.02, 0.12], foLr: [0.8, 0.9, 0], foRr: [0.7, 0.8, 0], hiLr: [0.4, 0.8, 0], hiRr: [0.4, 0.8, 0], tail1: [-0.1, 0, 0], jaw: [0.45, 0, 0] }], [0.72, 'o', { rt: [0.42, 0.2, 0] }], [0.82, 'i', { rt: [0.42, 0.17, 0], jaw: [0.3, 0, 0], neck: [0.3, 0.05, -0.1] }], [1, 's', { jaw: [0.28, 0, 0], foL: [-0.02, 0.13, 0.24] }]] } } };
}

/* ───────────────────────────── bones & skulls ───────────────────────────── */
function skull(B, C, h, cell, col, o = {}) {
  const H = (x, y, z) => [C[0] + x * h, C[1] + y * h, C[2] + z * h], hb = o.head || 'head', jb = o.jaw || 'jaw', dk = mulc(col, 0.16);
  B.sculpt(both([
    { b: hb, a: H(0.4, -0.5, 0.7), e: H(0.78, -0.42, 0.12), r: 0.15 * h, r2: 0.09 * h, k: 0.1 * h }, { b: jb, a: H(0.62, -0.62, 0.05), e: H(0.56, -1.12, 0.22), r: 0.11 * h, r2: 0.14 * h, k: 0.08 * h }, { b: jb, a: H(0.56, -1.12, 0.22), e: H(0.2, -1.36, 0.8), r: 0.14 * h, r2: 0.15 * h, k: 0.1 * h },
    { cut: 1, a: H(0.37, -0.17, 0.98), e: H(0.42, -0.2, 0.8), r: 0.25 * h, r2: 0.2 * h, k: 0.12 * h }, { cut: 1, a: H(1.02, -0.12, 0.3), r: 0.24 * h, k: 0.25 * h }, { cut: 1, a: H(0.6, -0.86, 0.72), r: 0.17 * h, k: 0.16 * h },
  ]).concat([
    { b: hb, a: H(0, 0.16, -0.28), e: H(0, 0.24, 0.18), r: 0.96 * h, r2: 0.86 * h, s: [0.86, 0.92, 1], k: 0.2 * h }, { b: hb, a: H(-0.42, 0.06, 0.8), e: H(0.42, 0.06, 0.8), r: 0.17 * h, k: 0.14 * h }, { b: hb, a: H(0, -0.5, 0.62), e: H(0, -0.86, 0.62), r: 0.38 * h, r2: 0.3 * h, s: [1.05, 1, 0.95], k: 0.18 * h }, { b: hb, a: H(0, -0.02, 0.9), e: H(0, -0.28, 1.02), r: 0.1 * h, r2: 0.08 * h, k: 0.08 * h },
    { b: jb, a: H(-0.18, -1.36, 0.82), e: H(0.18, -1.36, 0.82), r: 0.17 * h, k: 0.1 * h }, { cut: 1, a: H(0, -0.46, 1.06), e: H(0, -0.56, 1.02), r: 0.075 * h, r2: 0.13 * h, k: 0.05 * h },
  ]), { cell, tau: cell, keep: o.keep || 0.5, color: col, disp: (x, y, z) => 0.012 * h * noise3((x * 5) / h, (y * 5) / h, (z * 5) / h), paint: (c, p, n, ao) => { const st = 0.5 + 0.5 * fbm3((p[0] * 3) / h, (p[1] * 2) / h, (p[2] * 3) / h); return mixc(dk, mulc(c, 0.7 + 0.45 * st), smoothstep(0.15, 0.6, ao)); } });
  for (let i = 0; i < 10; i++) { const a = (i - 4.5) * 0.3, x = Math.sin(a) * 0.34, z = 0.6 + Math.cos(a) * 0.4, w = 0.055 - Math.abs(i - 4.5) * 0.002; for (const [y0, y1, b] of [[-0.88, -1.06, hb], [-1.24, -1.08, jb]]) B.tube([H(x, y0, z), H(x * 1.02, y1, z + 0.02)], [w * h, w * 0.75 * h], { sides: 4, skin: b, color: mulc(col, 1.1) }); }
  for (const s of [1, -1]) B.ball(H(s * 0.38, -0.18, 0.72), 0.115 * h, { nu: 6, nv: 4, skin: hb, color: hex(0x1a4a70), glow: () => 2 });
}
/** open bony hand along the forearm direction; fingers skinned to `fi` */
function boneHand(B, wr, d, s, wrB, fiB, L, r, col) {
  const D = nrm(d), Z = nrm(add([0, 0, 1], D, -D[2])), I = nrm(cross(D, Z)).map((x) => x), inn = I[0] * s > 0 ? mulc(I, -1) : I, P = (a, b, c) => add(add(add(wr, D, a * L), Z, b * L), inn, c * L), rr = (t) => r * (0.72 + 0.5 * Math.cos(t * TAU * 3) ** 2) * (1 - t * 0.55);
  for (let i = 0; i < 4; i++) { const z = 0.2 - i * 0.135, l = [0.92, 1, 0.95, 0.78][i], sp = (1.5 - i) * 0.07; B.tube([P(0.02, z * 0.5, 0), P(0.24, z * 0.85, -0.02), P(0.45, z, 0)], [r * 1.1, r * 0.75, r * 1.15], { sides: 5, skin: wrB, color: col }); const f = [[0.45, 0, 0], [0.6, sp, 0.0], [0.45 + 0.33 * l, sp * 1.6, 0.05], [0.45 + 0.46 * l, sp * 2, 0.12], [0.45 + 0.56 * l, sp * 2.2, 0.22], [0.45 + 0.6 * l, sp * 2.2, 0.36]]; B.tube(f.map(([a, b, c]) => P(a, z + b, c)), (t) => (t > 0.98 ? 0.0008 : rr(t)), { sides: 5, skin: fiB, color: col }); }
  B.tube([P(0.05, 0.12, 0.03), P(0.22, 0.32, 0.1), P(0.4, 0.42, 0.2), P(0.52, 0.42, 0.33)], (t) => (t > 0.98 ? 0.0008 : rr(t) * 1.1), { sides: 5, skin: wrB, color: col });
}
const Z3 = [0, 0, 0];

/* ───────────────────────────── WRAITH ───────────────────────────── */
function wraithDef() {
  const list = [['root', null, Z3], ['hips', 'root', [0, 1.15, 0]], ['spine', 'hips', [0, 1.3, 0]], ['chest', 'spine', [0, 1.48, -0.01]], ['neck', 'chest', [0, 1.8, 0]], ['head', 'neck', [0, 1.92, 0.05]], ['jaw', 'head', [0, 1.9, 0.07]], ['shL', 'chest', [0.21, 1.72, 0]], ['elL', 'shL', [0.33, 1.42, -0.06]], ['wrL', 'elL', [0.38, 1.13, 0.06]], ['fiL', 'wrL', [0.395, 1.045, 0.095]], ['rb1', 'hips', [0, 1.1, 0]], ['rb2', 'rb1', [0, 0.8, -0.02]], ['rb3', 'rb2', [0, 0.5, -0.04]]];
  for (let i = 0; i < 6; i++) list.push(['shd' + i, 'root', Z3]);
  const sk = new Skel(withR(list)), body = new Build(sk), cloth = new Build(sk), ice = new Build(sk), bone = hex(0x7f8a8a), dk = hex(0x1a222b), mid = hex(0x303f4d), pale = hex(0x4d6d80);
  skull(body, [0, 1.985, 0.06], 0.092, 0.0125, bone, { keep: 0.42 });
  // spine, ribs, collarbones, arm bones
  body.tube([[0, 1.1, -0.04], [0, 1.3, -0.03], [0, 1.5, -0.07], [0, 1.7, -0.06], [0, 1.88, 0]], (t) => 0.03 * (0.8 + 0.3 * Math.abs(Math.sin(t * 40))), { sides: 6, skinFn: (t) => (t < 0.3 ? 'spine' : t < 0.8 ? 'chest' : 'neck'), color: mulc(bone, 0.6) });
  for (const s of [1, -1]) {
    for (let i = 0; i < 6; i++) { const y = 1.68 - i * 0.062, w = 0.15 - Math.abs(i - 2) * 0.012; body.tube([[s * 0.02, y + 0.02, -0.08], [s * w * 0.8, y + 0.015, -0.07], [s * w, y - 0.02, 0.0], [s * w * 0.75, y - 0.045, 0.085], [s * 0.025, y - 0.03, 0.12]], [0.012, 0.012, 0.011, 0.01, 0.008], { sides: 4, cap: false, skin: 'chest', color: mulc(bone, 0.75) }); }
    const L = s > 0 ? 'L' : 'R', sh = sk.at('sh' + L), el = sk.at('el' + L), wr = sk.at('wr' + L); body.tube([[s * 0.02, 1.72, 0.09], [s * 0.12, 1.75, 0.07], sh], [0.012, 0.012, 0.02], { sides: 5, skin: 'chest', color: bone }); body.tube([sh, lp(sh, el, 0.5), el], [0.026, 0.017, 0.026], { sides: 6, skin: 'sh' + L, color: mulc(bone, 0.7) });
    for (const o of [0.014, -0.014]) body.tube([add(el, [0, 0, o]), add(lp(el, wr, 0.5), [o * 0.7, 0, o * 1.2]), add(wr, [0, 0, o])], [0.02, 0.011, 0.016], { sides: 5, skin: 'el' + L, color: bone }); boneHand(body, wr, sub(wr, el), s, 'wr' + L, 'fi' + L, 0.27, 0.013, bone);
    // sleeve: wide, torn, hanging bell
    const D = nrm(sub(wr, el)), arm = (v) => (v < 0.42 ? lp(add(sh, [-s * 0.03, 0.03, 0]), el, v / 0.42) : add(lp(el, wr, (v - 0.42) / 0.5), [0, 0, 0])); cloth.patch(14, 9, (u, v) => { const a = u * TAU, c = arm(v), hang = Math.max(0, -Math.sin(a)) * smoothstep(0.4, 1, v), r = 0.075 + 0.06 * smoothstep(0.3, 1, v) + 0.012 * Math.sin(a * 4 + v * 6) * v; return [c[0] + Math.cos(a) * r * 0.85, c[1] + 0.02 - hang * 0.34 * (0.8 + 0.2 * Math.sin(u * 40)), c[2] + Math.sin(a) * r + (Math.sin(a) < 0 ? -hang * 0.08 : 0)]; }, { closed: 1, out: lp(sh, wr, 0.4), skinFn: (p, u, v) => (v < 0.1 ? [['chest', 0.5], ['sh' + L, 0.5]] : [['sh' + L, 1 - smoothstep(0.3, 0.55, v)], ['el' + L, smoothstep(0.3, 0.55, v)]]), colorFn: (p, u, v) => mulc(mixc(dk, mid, v), 0.55 + 0.7 * (0.5 + 0.5 * Math.sin(u * TAU * 4 + v * 6))), sway: (u, v) => 0.018 * v * v });
  }
  // robes: outer, inner and streaming strips
  const rs = (p) => { const y = p[1], a = []; const seg = [['chest', 1.55], ['spine', 1.32], ['hips', 1.12], ['rb1', 0.88], ['rb2', 0.58], ['rb3', 0.28]]; if (y >= 1.55) return [['chest', 1]]; for (let i = 0; i < 5; i++) if (y >= seg[i + 1][1]) { const t = (y - seg[i + 1][1]) / (seg[i][1] - seg[i + 1][1]); return [[seg[i][0], t], [seg[i + 1][0], 1 - t]]; } return [['rb3', 1]]; };
  const prof = (v) => lerp(lerp(0.2, 0.17, smoothstep(0, 0.3, v)), 0.46, smoothstep(0.3, 1, v) ** 1.25);
  const robe = (nu, nv, k, y0, y1, sc, seed, c0, c1, open, gl) => cloth.patch(nu, nv, (u, v) => { const a0 = open * (1 - smoothstep(0.25, 0.5, v)), a = lerp(a0, TAU - a0, u), f = 0.22 + 0.78 * smoothstep(0.12, 0.9, v), r = prof(v) * sc * (1 + 0.035 * Math.sin(a * 13 + v * 9) * (1 - v) + f * 0.17 * Math.sin(a * k + seed + v * 1.4) + f * 0.07 * Math.sin(a * (k * 2 + 1) + seed * 2)); const hem = 0.13 * noise3(Math.sin(a) * 3 + seed, Math.cos(a) * 3, 1) * smoothstep(0.7, 1, v); return [Math.sin(a) * r * 1.12 * (1 + 0.28 * (1 - smoothstep(0, 0.16, v))), lerp(y0, y1, v) + hem, Math.cos(a) * r * 0.84 - 0.06 * v * v]; }, { out: (p) => [0, p[1], 0], skinFn: rs, colorFn: (p, u, v) => mulc(mixc(c0, c1, smoothstep(0.35, 1, v)), 0.62 + 0.55 * (0.5 + 0.5 * Math.sin(u * TAU * k + seed + v * 1.4))), sway: (u, v) => 0.05 * v * v, glow: (u, v) => gl * smoothstep(0.6, 1, v) });
  robe(40, 16, 7, 1.76, 0.36, 1, 0.3, dk, mid, 0.34, 0.05); robe(32, 10, 5, 1.2, 0.1, 0.8, 2.1, mid, pale, 0, 0.16);
  const R = rng(12); for (let i = 0; i < 11; i++) { const a = (i / 11) * TAU + R() * 0.3, y0 = 1.2 - R() * 0.2, y1 = 0.02 + R() * 0.25, w = 0.05 + R() * 0.05, r0 = 0.2, r1 = 0.46 + R() * 0.1; cloth.patch(2, 9, (u, v) => { const r = lerp(r0, r1, v ** 0.8), b = a + (u - 0.5) * (w / r) * 2 * (1 - v * 0.4) + 0.15 * Math.sin(v * 5 + i); return [Math.sin(b) * r * 1.1, lerp(y0, y1, v), Math.cos(b) * r * 0.9 - 0.12 * v * v]; }, { out: (p) => [0, p[1], 0], skinFn: rs, colorFn: (p, u, v) => mixc(dk, mulc(pale, 0.8), v), sway: (u, v) => 0.09 * v * v, glow: (u, v) => 0.12 * v * v }); }
  // mantle + deep cowl
  cloth.patch(26, 6, (u, v) => { const a = u * TAU, r = lerp(0.1, 0.27, v ** 0.7) * (1 + 0.07 * v * Math.sin(a * 6)), z = Math.cos(a), sd = Math.abs(Math.sin(a)); return [Math.sin(a) * r * 1.3, 1.84 - v * (0.13 + 0.17 * (1 - sd)) - 0.05 * v * noise3(u * 14, 3, 1), z * r * 0.8]; }, { closed: 1, out: [0, 1.6, 0], skinFn: (p, u, v) => (v < 0.3 ? [['neck', 0.5], ['chest', 0.5]] : 'chest'), colorFn: (p, u, v) => mulc(mixc(mid, dk, v), 0.7 + 0.4 * Math.sin(u * TAU * 6)), sway: (u, v) => 0.008 * v });
  const hood = (k, c0, c1) => cloth.patch(16, 11, (u, v) => { const a = lerp(-1, 1, u) * lerp(2.45, 3.1, smoothstep(0.35, 0.8, v)), b = v * 2.0, open = 0.02 + 0.045 * Math.cos(a) ** 2; const rx = 0.135 * k, ry = 0.175 * k, sb = Math.sin(Math.min(b, Math.PI / 2) * 1), z = 0.215 - v * 0.36 - 0.02 * Math.abs(Math.sin(a)); const rr = v < 0.7 ? 1 - 0.1 * (1 - v) + 0.03 * Math.sin(v * 9) : Math.sqrt(Math.max(0, 1 - ((v - 0.7) / 0.3) ** 2)); const top = Math.max(0, Math.cos(a)); return [Math.sin(a) * rx * rr * (1 + 0.1 * noise3(u * 5, v * 5, 1)), 1.975 + Math.cos(a) * ry * rr + top * 0.03 * (1 - v) - 0.03 * v * (1 - top), z + top * open]; }, { vscale: 0.5, out: [0, 1.96, 0.02], skinFn: (p) => (p[1] < 1.87 ? [['neck', 0.6], ['head', 0.4]] : 'head'), colorFn: (p, u, v) => mulc(mixc(c0, c1, v), 0.8 + 0.3 * noise3(u * 12, v * 5, 4)) }); hood(1.06, mulc(mid, 1.15), mid); hood(0.97, mulc(dk, 0.5), mulc(dk, 0.3));
  body.ball([0, 1.52, 0.0], 0.05, { nu: 8, nv: 6, skin: 'chest', color: hex(0x9fe6ff), glow: () => 0.9 });
  for (let i = 0; i < 6; i++) ice.crystal([0, 0, -0.06], [0, 0, 1], 0.21 + R() * 0.08, 0.034 + R() * 0.008, { skin: 'shd' + i, rnd: R, both: 1, glow: 0.6 });
  for (const s of [1, -1]) for (let i = 0; i < 4; i++) ice.crystal([s * (0.17 + i * 0.035), 1.77 - i * 0.012, -0.05 + (i % 2) * 0.05], [s * (0.5 + i * 0.2), 1, -0.35], 0.2 - i * 0.03, 0.022, { skin: 'chest', rnd: R, glow: 0.3 });
  for (let i = 0; i < 5; i++) ice.crystal([(i - 2) * 0.045, 2.14 - Math.abs(i - 2) * 0.012, 0.1], [(i - 2) * 0.22, 1, -0.15], 0.17 - Math.abs(i - 2) * 0.035, 0.015, { skin: 'head', rnd: R, glow: 0.4 });
  const placed = new Set([0, 1, 2, 3, 4, 5].map((i) => sk.id('shd' + i))), i0 = sk.id('shd0'), zAx = V(0, 0, 1), dir = V();
  const HL = [0.44, -0.3, 0.3], HR = [-0.44, -0.3, 0.3];
  const loco = (m) => { const t = m.t, v = m.mv, b = Math.sin(t * 1.5); m.put('hp', 0.03 * Math.sin(t * 0.8), 0.06 * b + 0.04, 0); m.put('hips', 0.1 * v + clamp(m.speed * 0.04, 0, 0.25), 0, clamp(-m.turn * 0.06, -0.25, 0.25)); m.put('spine', 0.05 + 0.02 * b, 0.04 * Math.sin(t * 0.9), 0); m.put('chest', 0.06 + 0.03 * Math.sin(t * 1.5 - 0.5), clamp(m.turn * 0.05, -0.2, 0.2), 0); m.put('neck', -0.05 - 0.1 * v, 0, 0); m.put('head', 0.12 - 0.12 * v, 0.14 * Math.sin(t * 0.6), 0.06 * Math.sin(t * 0.83)); m.put('jaw', 0.12 + 0.05 * Math.sin(t * 1.1), 0, 0);
    m.put('rb1', 0.08 + m.lag * 0.75, 0, 0.04 * Math.sin(t * 1.1) + clamp(m.turn * 0.05, -0.2, 0.2)); m.put('rb2', 0.05 + m.lag * 0.6 + 0.05 * Math.sin(t * 1.5 - 1), 0, 0.06 * Math.sin(t * 1.1 - 0.7)); m.put('rb3', m.lag * 0.5 + 0.08 * Math.sin(t * 1.5 - 1.8), 0, 0.08 * Math.sin(t * 1.1 - 1.4));
    m.put('hL', HL[0] - 0.05 * v, HL[1] + 0.03 * Math.sin(t * 1.5 + 0.8) + 0.02 * v, HL[2] - 0.12 * v); m.put('hR', HR[0] + 0.05 * v, HR[1] + 0.03 * Math.sin(t * 1.5 + 1.6) + 0.02 * v, HR[2] - 0.12 * v); m.put('hLr', 0.35 + 0.1 * Math.sin(t * 1.3), 0, 0.2); m.put('hRr', 0.35 + 0.1 * Math.sin(t * 1.3 + 2), 0, -0.2); m.put('fiL', 0.1, 0, -0.1 + 0.15 * Math.sin(t * 2.1)); m.put('fiR', 0.1, 0, 0.1 + 0.15 * Math.sin(t * 1.9)); };
  const place = (m, i, pos, q) => { const k = i - i0, c = m.get('sh', _t2), g = clamp(c.x), a = m.t * (1.1 + g * 5) + (k / 6) * TAU, r = lerp(0.78, 0.3, g); const ox = Math.cos(a) * r, oy = 1.42 + 0.16 * Math.sin(m.t * 1.7 + k * 2.1) + m.cur[m.ch.get('hp') + 1], oz = Math.sin(a) * r * 0.85; pos.set(ox, lerp(oy, 1.62 + Math.sin(a) * 0.32, g), lerp(oz, 0.72 + c.y, g)); dir.set(-Math.sin(a) * (1 - g), 0.7 * (1 - g), Math.cos(a) * (1 - g) + g).normalize(); q.setFromUnitVectors(zAx, dir); };
  const K = (o) => o, claw = (s) => { const a = s > 0 ? 'hL' : 'hR', b = s > 0 ? 'hR' : 'hL', m = (x, y, z) => [x * s, y, z]; return { keys: [[0, 's', { chest: [0.06, 0, 0], hp: Z3, [a]: m(0.44, -0.3, 0.3), [b]: m(-0.44, -0.3, 0.3), pw: [1, 0, 0] }], [0.36, 's', { chest: [-0.12, 0.55 * s, 0], hp: [0, 0.12, -0.18], [a]: m(0.42, 0.42, -0.12), [b]: m(-0.3, -0.05, 0.42), head: [0.1, -0.35 * s, 0.1], pw: [1.9, 0, 0], jaw: [0.35, 0, 0], [a + 'r']: [-0.5, 0, 0] }], [0.5, 'i', { chest: [0.25, -0.35 * s, 0], hp: [0, 0.0, 0.32], [a]: m(0.05, 0.02, 0.6), [b]: m(-0.45, -0.2, 0.05), head: [0, 0.2 * s, 0], pw: [2.6, 0, 0] }], [0.66, 'o', { chest: [0.3, -0.6 * s, 0], hp: [0, -0.05, 0.3], [a]: m(-0.26, -0.35, 0.42), [b]: m(-0.45, -0.3, -0.05), pw: [1.3, 0, 0] }], [1, 's', { chest: [0.06, 0, 0], hp: Z3, [a]: m(0.44, -0.3, 0.3), [b]: m(-0.44, -0.3, 0.3), head: Z3, pw: [1, 0, 0], jaw: [0.12, 0, 0] }]] }; };
  const spread = { keys: [[0, 's', { hL: HL, hR: HR, chest: Z3, head: Z3, jaw: [0.1, 0, 0], pw: [1, 0, 0], sh: Z3, hp: Z3 }], [0.25, 's', { hL: [0.2, -0.2, 0.35], hR: [-0.2, -0.2, 0.35], chest: [0.35, 0, 0], head: [0.35, 0, 0] }], [0.48, 'b', { hL: [0.62, 0.3, 0.12], hR: [-0.62, 0.3, 0.12], chest: [-0.28, 0, 0], head: [-0.35, 0, 0], jaw: [0.62, 0, 0], pw: [2.6, 0, 0], hp: [0, 0.25, 0] }], [0.78, 'l', { hL: [0.62, 0.34, 0.08], hR: [-0.62, 0.34, 0.08], chest: [-0.28, 0, 0], head: [-0.35, 0, 0], jaw: [0.55, 0, 0], pw: [2.2, 0, 0], hp: [0, 0.25, 0] }], [1, 's', { hL: HL, hR: HR, chest: Z3, head: Z3, jaw: [0.1, 0, 0], pw: [1, 0, 0], hp: Z3 }]], shake: 0.02 };
  const A = (L, S) => ({ up: 'sh' + L, lo: 'el' + L, end: 'wr' + L, pole: [0, 0, -1], poleA: [0.75 * S, -0.55, -0.6] });
  return { skel: sk, height: 2.25, radius: 0.5, arms: [A('L', 1), A('R', -1)], loco, place, placed, rest: {}, muzzle: ['chest', [0, 1.62, 0.95]], onHit: (m, k, s) => { m.inc('hp', 0, 0.05 * k, -0.22 * k); m.inc('chest', -0.35 * k, 0.4 * k * s, 0); m.inc('head', -0.3 * k, 0.3 * k * s, 0.2 * k); m.inc('hL', 0.12 * k, 0.15 * k, 0.1 * k); m.inc('hR', -0.12 * k, 0.15 * k, 0.1 * k); m.inc('rb1', -0.3 * k, 0, 0); },
    parts: [[body.geometry(), { tex: 'bone', scale: 5, texAmt: 0.7, rough: 0.62, nrm: 0.8, glow: 0x59d2ff, rim: [0.05, 0.12, 0.18], dscale: 8 }], [cloth.geometry(), { tex: 'cloth', scale: 3, texAmt: 0.65, rough: 0.92, roughAmt: 0.2, nrm: 0.8, double: 1, cloth: 1, glow: 0x3fa8e0, rim: [0.03, 0.08, 0.12] }], [ice.geometry(), iceKind]],
    actions: { attack1: claw(-1), attack2: claw(1), charge: { full: 1, keys: [[0, 's', { hL: [0.25, 0.1, 0.55], hR: [-0.25, 0.1, 0.55], hips: [0.5, 0, 0], head: [-0.4, 0, 0], jaw: [0.6, 0, 0], pw: [1.8, 0, 0] }], [1, 's', { hL: [0.25, 0.1, 0.55], hR: [-0.25, 0.1, 0.55], hips: [0.5, 0, 0], head: [-0.4, 0, 0], jaw: [0.6, 0, 0], pw: [1.8, 0, 0] }]] },
      cast: { keys: [[0, 's', { hL: HL, hR: HR, chest: Z3, head: Z3, pw: [1, 0, 0], sh: Z3, hp: Z3, jaw: [0.1, 0, 0], fiL: Z3, fiR: Z3 }], [0.2, 's', { hL: [0.5, 0.2, 0.15], hR: [-0.5, 0.2, 0.15], chest: [-0.12, 0, 0], sh: [0.7, 0, 0] }], [0.4, 's', { hL: [0.24, 0.3, 0.2], hR: [-0.24, 0.3, 0.2], chest: [-0.28, 0, 0], head: [0.15, 0, 0], pw: [2.8, 0, 0], sh: [1, -0.25, 0], hp: [0, 0.16, -0.15], jaw: [0.3, 0, 0] }], [0.5, 'i', { hL: [0.14, 0.06, 0.62], hR: [-0.14, 0.06, 0.62], hLr: [-0.7, 0, 0], hRr: [-0.7, 0, 0], chest: [0.28, 0, 0], head: [-0.2, 0, 0], pw: [3.4, 0, 0], sh: [1, 0.75, 0], hp: [0, 0.05, 0.2], jaw: [0.6, 0, 0] }], [0.68, 'o', { hL: [0.2, 0.02, 0.56], hR: [-0.2, 0.02, 0.56], chest: [0.22, 0, 0], pw: [1.4, 0, 0], sh: [0.5, 0.5, 0], jaw: [0.3, 0, 0] }], [1, 's', { hL: HL, hR: HR, chest: Z3, head: Z3, pw: [1, 0, 0], sh: Z3, hp: Z3, jaw: [0.1, 0, 0] }]] },
      slam: { keys: [[0, 's', { hL: HL, hR: HR, chest: Z3, hp: Z3, pw: [1, 0, 0], sh: Z3 }], [0.4, 's', { hL: [0.2, 0.6, 0.05], hR: [-0.2, 0.6, 0.05], chest: [-0.35, 0, 0], hp: [0, 0.35, -0.1], pw: [2.6, 0, 0], sh: [0.6, 0, 0] }], [0.5, 'i', { hL: [0.25, -0.3, 0.55], hR: [-0.25, -0.3, 0.55], chest: [0.55, 0, 0], hp: [0, -0.2, 0.15], pw: [3.2, 0, 0] }], [1, 's', { hL: HL, hR: HR, chest: Z3, hp: Z3, pw: [1, 0, 0], sh: Z3 }]] }, roar: spread,
      stagger: { full: 1, keys: [[0, 's', { hp: Z3, hips: Z3, chest: Z3, head: Z3, hL: HL, hR: HR, pw: [1, 0, 0] }], [0.2, 'o', { hp: [0.06, -0.15, -0.35], hips: [-0.3, 0.3, 0.2], chest: [-0.3, 0.3, 0.1], head: [-0.4, 0.3, 0.3], hL: [0.6, 0.0, 0.25], hR: [-0.6, 0.2, 0.2], pw: [0.35, 0, 0], jaw: [0.6, 0, 0] }], [0.6, 's', { hp: [-0.04, -0.25, -0.25], hips: [0.3, -0.1, -0.1], chest: [0.35, 0, 0], head: [0.45, 0, -0.2], hL: [0.35, -0.5, 0.2], hR: [-0.35, -0.5, 0.2], pw: [0.4, 0, 0] }], [1, 's', { hp: Z3, hips: Z3, chest: Z3, head: Z3, hL: HL, hR: HR, pw: [1, 0, 0] }]] },
      spawn: { full: 1, keys: [[0, 's', { hp: [0, -0.75, 0], chest: [0.5, 0, 0], head: [0.5, 0, 0], hL: [0.15, -0.3, 0.3], hR: [-0.15, -0.3, 0.3], pw: [3, 0, 0], sh: [1, -0.7, 0] }], [0.6, 's', { hp: [0, 0.22, 0], chest: [-0.2, 0, 0], head: [-0.25, 0, 0], hL: [0.6, 0.15, 0.2], hR: [-0.6, 0.15, 0.2], pw: [2.5, 0, 0], sh: Z3 }], [1, 's', { hp: Z3, chest: Z3, head: Z3, hL: HL, hR: HR, pw: [1, 0, 0] }]] },
      die: { hold: 1, full: 1, keys: [[0, 's', { hp: Z3, hips: Z3, spine: Z3, chest: Z3, neck: Z3, head: Z3, hL: HL, hR: HR, pw: [1, 0, 0], rb1: Z3, rb2: Z3, rb3: Z3, jaw: [0.1, 0, 0] }], [0.22, 'o', { hp: [0, 0.22, -0.2], chest: [-0.5, 0, 0], head: [-0.6, 0.2, 0], hL: [0.6, 0.25, 0.0], hR: [-0.6, 0.35, 0.0], pw: [3.2, 0, 0], jaw: [0.7, 0, 0] }], [0.7, 'i', { hp: [0, -0.82, 0], hips: [0.35, 0, 0], spine: [0.35, 0, 0], chest: [0.5, 0, 0], neck: [0.3, 0, 0], head: [0.4, 0.2, 0], hL: [0.35, -0.1, 0.45], hR: [-0.35, -0.12, 0.4], pw: [0.4, 0, 0], rb1: [1.2, 0, 0], rb2: [0.45, 0, 0], rb3: [0.05, 0, 0] }], [1, 's', { hp: [0, -0.88, 0.05], pw: [0, 0, 0], jaw: [0.35, 0, 0] }]] } } };
}

/* ───────────────────────────── humanoids ───────────────────────────── */
/** muscled torso/arms/legs from the skeleton joints. R torso radius, m muscle (1 lean .. 1.6 brute), a limb radius scale */
function humanPrims(sk, R, m, a, belly = 0) {
  const J = (n) => sk.at(n), ch = J('chest'), nk = J('neck'), hi = J('hips'), sh = J('shL'), el = J('elL'), wr = J('wrL'), hp = J('hpL'), kn = J('knL'), an = J('anL'), w = sh[0], Y = (t) => lerp(ch[1], nk[1], t), k = R * 0.35, L = R * a;
  const mid = [
    { b: 'chest', a: [0, Y(0.62), 0], e: [0, Y(0.05), 0.02 * R], r: R * 1.0, r2: R * 0.9, s: [1.28, 1, 0.92], k }, { b: 'spine', a: [0, Y(-0.05), 0.02 * R], e: [0, lerp(hi[1], ch[1], 0.35), 0.04 * R + belly * 0.3], r: R * 0.86, r2: R * (0.84 + belly * 0.35), s: [1.2, 1, 0.9], k }, { b: 'hips', a: [0, lerp(hi[1], ch[1], 0.15), 0], e: [0, hi[1] - R * 0.15, 0], r: R * 0.86, r2: R * 0.82, s: [1.2, 0.95, 0.92], k },
    { b: 'neck', a: [0, nk[1] - R * 0.35, nk[2] - R * 0.1], e: lp(nk, J('head'), 1.1), r: R * 0.5 * m ** 0.5, r2: R * 0.4, k },
  ];
  const side = [
    { b: 'chest', a: [w * 0.2, Y(0.5), R * 0.62], e: [w * 0.66, Y(0.62), R * 0.42], r: R * 0.4 * m ** 0.5, r2: R * 0.32, s: [1, 0.95, 0.75], k: R * 0.1 }, { b: 'chest', a: [w * 0.6, Y(0.42), -R * 0.25], e: [w * 0.45, Y(-0.25), -R * 0.1], r: R * 0.42 * m ** 0.5, r2: R * 0.25, k: R * 0.2 }, { b: 'chest', a: [w * 0.16, Y(1.0), -R * 0.25], e: [w * 0.8, sh[1] + R * 0.18, -R * 0.12], r: R * 0.36 * m ** 0.5, r2: R * 0.26, k: R * 0.25 }, { b: 'chest', a: [w * 0.3, Y(0.75), -R * 0.6], e: [w * 0.35, Y(0.2), -R * 0.62], r: R * 0.34, r2: R * 0.25, k: R * 0.15 },
    ...[0, 1, 2].map((i) => ({ b: i < 1 ? 'chest' : 'spine', a: [R * 0.2, lerp(Y(0.02), hi[1], i * 0.24), R * (0.78 + belly * 0.35)], r: R * 0.2 * m ** 0.5, s: [1, 0.8, 0.6], k: R * 0.07 })),
    { b: 'shL', a: sh, e: lp(sh, el, 0.42), r: L * 0.62 * m ** 0.6, r2: L * 0.34, k: R * 0.18 }, { b: 'shL', a: add(lp(sh, el, 0.3), [0, 0, L * 0.14]), e: add(lp(sh, el, 0.82), [0, 0, L * 0.12]), r: L * 0.33 * m ** 0.6, r2: L * 0.26, k: L * 0.12 }, { b: 'shL', a: add(lp(sh, el, 0.25), [0, 0, -L * 0.18]), e: add(lp(sh, el, 0.9), [0, 0, -L * 0.08]), r: L * 0.33 * m ** 0.6, r2: L * 0.24, k: L * 0.12 },
    { b: 'elL', a: add(el, [L * 0.05, 0, 0.02 * L]), e: lp(el, wr, 0.45), r: L * 0.32 * m ** 0.5, r2: L * 0.3 * m ** 0.6, k: L * 0.15 }, { b: 'elL', a: lp(el, wr, 0.3), e: wr, r: L * 0.34 * m ** 0.6, r2: L * 0.2, k: L * 0.12 },
    { b: 'hips', a: [hp[0] * 0.9, hp[1] + R * 0.05, -R * 0.4], r: R * 0.55, k: R * 0.25 }, { b: 'hpL', a: add(hp, [0, 0, 0]), e: lp(hp, kn, 0.95), r: L * 0.72 * m ** 0.4, r2: L * 0.42, k: R * 0.22 }, { b: 'hpL', a: add(lp(hp, kn, 0.2), [L * 0.16, 0, L * 0.24]), e: add(lp(hp, kn, 0.8), [L * 0.12, 0, L * 0.12]), r: L * 0.42 * m ** 0.5, r2: L * 0.3, k: L * 0.12 }, { b: 'hpL', a: add(lp(hp, kn, 0.45), [-L * 0.2, 0, L * 0.2]), e: add(lp(hp, kn, 0.86), [-L * 0.16, 0, L * 0.12]), r: L * 0.34 * m ** 0.5, r2: L * 0.26, k: L * 0.1 },
    { b: 'knL', a: add(kn, [0, 0, L * 0.12]), r: L * 0.36, k: L * 0.12 }, { b: 'knL', a: kn, e: an, r: L * 0.38, r2: L * 0.25, k: L * 0.15 }, { b: 'knL', a: add(lp(kn, an, 0.12), [0, 0, -L * 0.18]), e: add(lp(kn, an, 0.55), [0, 0, -L * 0.1]), r: L * 0.38 * m ** 0.5, r2: L * 0.22, k: L * 0.14 },
  ];
  return mid.concat(both(side));
}
/** closed fist around a Z-axis haft; forearm direction d */
function fistPrims(wr, d, bone, S, haft, side) {
  const D = nrm(d), Z = nrm(add([0, 0, 1], D, -D[2])), o = cross(D, Z), I = o[0] * side > 0 ? mulc(o, -1) : o, P = (a, b, c) => add(add(add(wr, D, a * S), Z, b * S), I, c * S), g = haft / S, out = [], f = 0.105, c0 = 1; // S = hand length; grip centre at D*c0*S
  out.push({ b: bone, a: P(0.05, 0, -0.02), e: P(0.62, 0.02, -0.26 - g * 0.5), r: S * 0.2, r2: S * 0.26, s: [1, 1, 1], k: S * 0.15 }, { b: bone, a: P(0.45, 0.2, -g - 0.2), e: P(0.45, -0.22, -g - 0.2), r: S * 0.2, r2: S * 0.18, k: S * 0.12 });
  for (let i = 0; i < 4; i++) { const z = 0.32 - i * 0.215, R = g + f * 1.15, l = [0.98, 1.05, 1, 0.9][i]; const q = (an, k = 1) => P(c0 + Math.sin(an) * R * k * l, z, -Math.cos(an) * R * k * l); const A = [q(-0.75, 1.5), q(0.25, 1.35), q(1.55, 1.15), q(2.9, 1.05), q(3.7, 1)]; for (let j = 0; j < 4; j++) out.push({ b: bone, a: A[j], e: A[j + 1], r: S * f * (1.12 - j * 0.05), r2: S * f * (1.07 - j * 0.05), k: S * 0.035 }); }
  out.push({ b: bone, a: P(0.35, 0.3, -0.05), e: P(0.75, 0.52, g + 0.05), r: S * 0.17, r2: S * 0.13, k: S * 0.08 }, { b: bone, a: P(0.75, 0.5, g + 0.05), e: P(1.12, 0.34, g + 0.13), r: S * 0.125, r2: S * 0.105, k: S * 0.03 });
  return out;
}
/** weapon + stance action set shared by the two-handers. K weapon-space scale, B body scale */
function bipedActions(K, B, o = {}) {
  const w = (x, y, z) => [x * K, y * K, z * K], b = (x, y, z) => [x * B, y * B, z * B], I = o.idle, N = { root: Z3, hp: Z3, hips: Z3, spine: Z3, chest: Z3, neck: Z3, head: Z3, jaw: [0.05, 0, 0], foL: Z3, foR: Z3, foLr: Z3, foRr: Z3 };
  delete N.root; const st = { ...N, ...I }, two = [1, 0.4 * K, 0], pw = (x) => [x, 0, 0];
  return {
    // diagonal overhead chop, right shoulder to front
    attack1: { keys: [[0, 's', { ...st, pw: pw(1) }], [0.3, 's', { wp: w(-0.3, 0.42, 0.02), wd: [-0.3, 0.62, -0.72], we: [0.1, 0.7, 0.7], lg: two, chest: [-0.16, -0.55, 0.06], spine: [-0.06, -0.25, 0], hips: [0, -0.2, 0], neck: [0.06, 0.3, 0], head: [0.05, 0.35, 0], hp: b(0, -0.05, -0.12), foR: b(-0.04, 0, -0.18), foL: b(0, 0, 0.02), pw: pw(1.5) }], [0.39, 'l', { wp: w(-0.28, 0.46, -0.03), wd: [-0.26, 0.5, -0.82], we: [0.1, 0.8, 0.55], hp: b(0, -0.06, -0.15), chest: [-0.2, -0.6, 0.06], foL: b(0, 0.1, 0.16), foLr: [-0.2, 0, 0], pw: pw(2) }], [0.5, 'i', { wp: w(-0.02, -0.12, 0.6), wd: [0.12, -0.38, 0.92], we: [0.15, -0.9, -0.38], chest: [0.32, 0.32, 0], spine: [0.18, 0.2, 0], hips: [0.05, 0.15, 0], neck: [-0.15, -0.2, 0], head: [-0.15, -0.2, 0], hp: b(0, -0.13, 0.16), foL: b(0, 0, 0.36), foLr: Z3, foR: b(-0.04, 0, -0.18), foRr: [0.35, 0, 0], pw: pw(2) }], [0.6, 'o', { wp: w(0.12, -0.36, 0.48), wd: [0.45, -0.72, 0.52], we: [0.4, -0.35, -0.85], chest: [0.42, 0.5, 0], pw: pw(1.2), hp: b(0, -0.15, 0.17) }], [0.74, 'l', { wp: w(0.12, -0.36, 0.46), wd: [0.45, -0.72, 0.52], we: [0.4, -0.35, -0.85], chest: [0.4, 0.48, 0], foL: b(0, 0, 0.34) }], [1, 's', { ...st, pw: pw(1) }]] },
    // wide horizontal sweep
    attack2: { keys: [[0, 's', { ...st, pw: pw(1) }], [0.38, 's', { wp: w(-0.42, 0.0, 0.12), wd: [-0.72, 0.12, -0.68], we: [-0.6, 0.1, 0.8], lg: two, chest: [0.05, -0.72, 0], spine: [0, -0.4, 0], hips: [0, -0.3, 0], neck: [0, 0.45, 0], head: [0, 0.5, 0], hp: b(-0.05, -0.12, -0.08), foR: b(-0.12, 0, -0.14), foL: b(0.08, 0, 0.1), pw: pw(1.8) }], [0.5, 'i', { wp: w(-0.06, -0.08, 0.6), wd: [-0.12, -0.12, 1], we: [1, 0, 0.1], chest: [0.18, 0.12, 0], spine: [0.08, 0.05, 0], hips: [0, 0.05, 0], neck: [-0.06, -0.05, 0], head: [-0.06, -0.05, 0], hp: b(0, -0.14, 0.08), pw: pw(2) }], [0.62, 'o', { wp: w(0.34, 0.0, 0.42), wd: [0.88, 0.1, 0.3], we: [0.3, 0.1, -0.95], chest: [0.12, 0.8, 0], spine: [0.05, 0.35, 0], hips: [0, 0.3, 0], neck: [0, -0.4, 0], head: [0, -0.45, 0], hp: b(0.05, -0.12, 0.06), foRr: [0.4, 0, 0], pw: pw(1.2) }], [0.76, 'l', { wp: w(0.32, -0.04, 0.42), wd: [0.88, 0.05, 0.3], we: [0.3, 0.1, -0.95], chest: [0.12, 0.75, 0] }], [1, 's', { ...st, pw: pw(1) }]] },
    // two-handed ground slam
    slam: { keys: [[0, 's', { ...st, pw: pw(1) }], [0.3, 's', { wp: w(-0.08, 0.6, 0.12), wd: [-0.05, 0.75, -0.66], we: [0, 0.66, 0.75], lg: two, chest: [-0.28, 0, 0], spine: [-0.18, 0, 0], neck: [0.1, 0, 0], head: [0.15, 0, 0], jaw: [0.35, 0, 0], hp: b(0, 0.0, -0.08), foR: b(-0.06, 0, -0.1), foL: b(0.06, 0, 0.06), foLr: [0.25, 0, 0], foRr: [0.25, 0, 0], pw: pw(2) }], [0.41, 'l', { wp: w(-0.08, 0.66, 0.02), wd: [-0.05, 0.55, -0.85], we: [0, 0.85, 0.55], chest: [-0.36, 0, 0], hp: b(0, 0.02, -0.1), pw: pw(2.6), foL: b(0.06, 0, 0.06) }], [0.5, 'i', { wp: w(0, -0.3, 0.58), wd: [0, -0.34, 0.94], we: [0, -0.94, -0.34], chest: [0.42, 0, 0], spine: [0.4, 0, 0], hips: [0.2, 0, 0], neck: [-0.25, 0, 0], head: [-0.3, 0, 0], jaw: [0.5, 0, 0], hp: b(0, -0.3, 0.05), foL: b(0.1, 0, 0.22), foLr: Z3, foRr: [0.4, 0, 0], pw: pw(3) }], [0.72, 'l', { wp: w(0, -0.31, 0.57), wd: [0, -0.36, 0.93], we: [0, -0.94, -0.34], chest: [0.44, 0, 0], spine: [0.4, 0, 0], hips: [0.2, 0, 0], hp: b(0, -0.32, 0.05), foL: b(0.1, 0, 0.22), pw: pw(1.3) }], [1, 's', { ...st, pw: pw(1) }]] },
    charge: { keys: [[0, 's', { wp: w(-0.2, -0.05, 0.42), wd: [-0.2, 0.5, 0.8], we: [0.2, -0.7, 0.6], lg: two, chest: [0.3, -0.25, 0], spine: [0.15, 0, 0], neck: [-0.2, 0.1, 0], head: [-0.25, 0.1, 0], jaw: [0.4, 0, 0], pw: pw(1.7) }], [1, 's', { wp: w(-0.2, -0.05, 0.42), wd: [-0.2, 0.5, 0.8], we: [0.2, -0.7, 0.6], lg: two, chest: [0.3, -0.25, 0], spine: [0.15, 0, 0], neck: [-0.2, 0.1, 0], head: [-0.25, 0.1, 0], jaw: [0.4, 0, 0], pw: pw(1.7) }]] },
    // free left hand hurls ice
    cast: { keys: [[0, 's', { ...st, pw: pw(1) }], [0.38, 's', { ...I, lg: Z3, hL: w(0.5, 0.42, -0.3), hLr: [-0.5, 0, 0], chest: [-0.2, 0.6, 0], spine: [-0.05, 0.25, 0], neck: [0, -0.35, 0], head: [0.05, -0.4, 0], hp: b(0, -0.05, -0.1), foL: b(0.04, 0, -0.16), foR: b(-0.02, 0, 0.1), pw: pw(2.6) }], [0.5, 'i', { ...I, lg: Z3, hL: w(0.12, 0.3, 0.82), hLr: [-0.6, 0, 0], chest: [0.25, -0.45, 0], spine: [0.1, -0.2, 0], neck: [-0.1, 0.25, 0], head: [-0.1, 0.3, 0], hp: b(0, -0.1, 0.12), pw: pw(3) }], [0.64, 'o', { lg: Z3, hL: w(-0.05, -0.1, 0.62), chest: [0.32, -0.55, 0], pw: pw(1.4) }], [1, 's', { ...st, pw: pw(1) }]] },
    roar: { shake: 0.018, keys: [[0, 's', { ...st, pw: pw(1) }], [0.22, 's', { chest: [0.35, 0, 0], spine: [0.15, 0, 0], neck: [0.2, 0, 0], head: [0.25, 0, 0], hp: b(0, -0.12, 0), wp: w(-0.42, -0.3, 0.32), wd: [-0.45, 0.3, 0.8], we: [0, -1, 0.3], lg: Z3, hL: w(0.35, -0.35, 0.35) }], [0.46, 'b', { chest: [-0.32, 0, 0], spine: [-0.16, 0, 0], neck: [-0.2, 0, 0], head: [-0.3, 0, 0], jaw: [0.6, 0, 0], hp: b(0, -0.04, -0.02), wp: w(-0.66, -0.02, 0.12), wd: [-0.6, 0.72, 0.3], we: [-0.5, -0.4, 0.4], lg: Z3, hL: w(0.72, 0.02, 0.2), hLr: [-0.4, 0, 0], foL: b(0.08, 0, 0.04), foR: b(-0.08, 0, -0.04), pw: pw(3) }], [0.8, 'l', { chest: [-0.3, 0, 0], spine: [-0.16, 0, 0], neck: [-0.2, 0.08, 0], head: [-0.3, 0, 0], jaw: [0.55, 0, 0], hp: b(0, -0.04, -0.02), wp: w(-0.66, 0, 0.12), wd: [-0.6, 0.72, 0.3], we: [-0.5, -0.4, 0.4], lg: Z3, hL: w(0.72, 0.04, 0.2), foL: b(0.08, 0, 0.04), foR: b(-0.08, 0, -0.04), pw: pw(2.6) }], [1, 's', { ...st, pw: pw(1) }]] },
    stagger: { full: 1, keys: [[0, 's', st], [0.18, 'o', { hp: b(0.04, -0.14, -0.22), hips: [-0.1, 0.1, 0.08], spine: [-0.12, 0.2, 0], chest: [-0.2, 0.35, 0.1], neck: [-0.25, 0.1, 0], head: [-0.25, 0.15, 0.15], jaw: [0.45, 0, 0], wp: w(-0.55, -0.25, 0.25), wd: [-0.6, -0.1, 0.7], we: [0, -1, 0], lg: Z3, hL: w(0.6, 0.0, 0.3), foL: b(0.03, 0, -0.05), foR: b(-0.05, 0, -0.32) }], [0.55, 's', { hp: b(0.02, -0.34, -0.16), hips: [0.25, 0, 0], spine: [0.25, 0, 0], chest: [0.3, -0.1, 0], neck: [0.2, 0, 0], head: [0.25, 0, -0.1], jaw: [0.25, 0, 0], wp: w(-0.42, -0.35, 0.35), wd: [-0.35, -0.42, 0.85], we: [0, -1, 0], hL: w(0.3, -0.52, 0.34), foL: b(0.03, 0, 0.1), foR: b(-0.05, 0, -0.36), foRr: [0.6, 0, 0] }], [1, 's', st]] },
    spawn: { full: 1, keys: [[0, 's', { ...st, hp: b(0, -0.42, 0), foR: b(-0.05, 0, -0.35), foRr: [0.8, 0, 0], foL: b(0.05, 0, 0.12), hips: [0.2, 0, 0], spine: [0.3, 0, 0], chest: [0.35, 0, 0], neck: [0.3, 0, 0], head: [0.35, 0, 0], pw: pw(0) }], [0.4, 's', { hp: b(0, -0.4, 0), chest: [0.3, 0, 0], head: [0.3, 0, 0], neck: [0.3, 0, 0], spine: [0.3, 0, 0], pw: pw(0.4) }], [0.8, 's', { hp: b(0, -0.05, 0), chest: [-0.12, 0, 0], spine: [-0.05, 0, 0], hips: Z3, neck: [-0.1, 0, 0], head: [-0.12, 0, 0], foR: Z3, foRr: Z3, foL: Z3, pw: pw(2.4) }], [1, 's', { ...st, pw: pw(1) }]] },
    die: { hold: 1, full: 1, keys: [[0, 's', { ...st, pw: pw(1) }], [0.16, 'o', { chest: [-0.3, 0.2, 0], spine: [-0.15, 0, 0], neck: [-0.2, 0, 0], head: [-0.35, 0.1, 0.1], jaw: [0.6, 0, 0], hp: b(0, -0.06, -0.12), foR: b(-0.03, 0, -0.2), wp: w(-0.5, -0.2, 0.25), wd: [-0.5, 0.2, 0.8], we: [0, -1, 0.2], lg: Z3, hL: w(0.5, 0.1, 0.35), pw: pw(2.4) }], [0.42, 'i', { hp: b(0, -0.56, 0.06), hips: [0.1, 0, 0], spine: [0.1, 0, 0], chest: [0.15, 0, 0], neck: [0.2, 0, 0], head: [0.3, 0, 0], jaw: [0.3, 0, 0], foL: b(0.03, 0.03, -0.36), foR: b(-0.03, 0.03, -0.44), foLr: [1.25, 0, 0], foRr: [1.25, 0, 0], wp: w(-0.45, -0.38, 0.3), wd: [-0.35, -0.5, 0.8], we: [0, -1, 0], hL: w(0.42, -0.5, 0.2) }], [0.54, 'l', { hp: b(0, -0.57, 0.06), hips: [0.12, 0, 0], spine: [0.15, 0, 0], chest: [0.2, 0, 0], pw: pw(0.8) }], [0.8, 'i', { hp: b(0, o.lie ?? -0.98, 0.3), hips: [1.42, 0.0, 0.06], spine: [0.06, 0, 0], chest: [0.02, 0, 0.05], neck: [-0.1, 0.25, 0], head: [-0.2, 0.5, 0], foL: b(0.06, 0.06, -0.62), foR: b(-0.08, 0.06, -0.7), foLr: [1.5, 0, 0], foRr: [1.5, 0, 0], wp: w(-0.62, 0.22, 0.2), wd: [-0.35, 0.95, 0.12], we: [-1, -0.3, 0], hL: w(0.62, 0.3, 0.12), pw: pw(0.2) }], [1, 'o', { hp: b(0, (o.lie ?? -0.98) - 0.01, 0.32), pw: pw(0), jaw: [0.35, 0, 0] }]] },
  };
}
/** idle/walk/run for bipeds. h: leg length scale, heavy: slower cadence */
function bipedLoco(o) {
  const B = o.B, I = o.idle, K = o.K;
  return (m, dt) => {
    const s = m.speed, v = m.mv, run = smoothstep(o.run[0], o.run[1], s), T = lerp(o.T[0], o.T[1], run) / (0.75 + 0.25 * clamp(s / o.run[0], 0.5, 1.3)); if (v > 0.01) m.phase = (m.phase + dt / T) % 1; const f = m.phase, st = lerp(0.6, 0.4, run), L = Math.min(s * st * T, o.maxL), t = m.t, br = Math.sin(t * o.breath), id = 1 - v;
    const sw = Math.sin(TAU * f), c2 = Math.cos(TAU * 2 * f); m.put('hp', -0.035 * B * Math.cos(TAU * (f - st / 2)) * v + 0.014 * B * Math.sin(t * o.breath * 0.4) * id, (-0.045 - run * 0.07) * B * v + (0.022 + run * 0.02) * B * c2 * v * (run > 0.5 ? -1 : 1) - 0.03 * B - 0.006 * B * br * id, 0.03 * B * run);
    const tw = Math.cos(TAU * (f - 0.02)); m.put('hips', 0.04 * v + 0.1 * run, -tw * 0.14 * v + 0.12 * id, 0.03 * sw * v); m.put('spine', 0.04 + 0.05 * v + 0.1 * run + 0.015 * br, tw * 0.1 * v - 0.04 * id, -0.03 * sw * v); m.put('chest', 0.06 + (o.hunch || 0) + 0.04 * v + 0.12 * run + 0.022 * br, tw * 0.17 * v - 0.14 * id + clamp(m.turn * 0.05, -0.2, 0.2), 0); m.put('neck', -0.04 - 0.1 * run - (o.hunch || 0) * 0.6, clamp(m.turn * 0.05, -0.2, 0.2), 0); m.put('head', -0.05 - 0.05 * v - 0.15 * run - 0.01 * br, 0.1 * Math.sin(t * 0.45) * id - tw * 0.1 * v, 0.04 * Math.sin(t * 0.31) * id); m.put('jaw', 0.05 + 0.03 * br, 0, 0);
    for (const [S, L0, off] of [[1, 'foL', 0], [-1, 'foR', 0.5]]) { const g = gait(f + off, st, L, (0.13 + 0.12 * run) * B); m.put(L0, S * (0.05 * id - 0.02 * v) * B, g.y * v, g.z * v + S * 0.09 * B * id); m.put(L0 + 'r', g.p * v, S * lerp(0.35, 0.12, v), 0); }
    const wp = I.wp, wd = I.wd, bb = 0.012 * K * br; m.put('wp', wp[0] + 0.02 * K * tw * v, wp[1] + bb + 0.02 * K * c2 * v + 0.05 * K * run, wp[2] + 0.03 * K * tw * v); m.put('wd', wd[0], wd[1] + 0.05 * tw * v + (o.up ?? 0.12) * run + (o.upW || 0) * v, wd[2] + 0.02 * br); m.put('we', ...I.we); m.put('lg', ...I.lg); m.put('hL', I.hL[0], I.hL[1] + bb, I.hL[2] - 0.28 * K * tw * v); m.put('hLr', -0.15, 0, 0);
    if (o.extra) o.extra(m, v, run, br, tw);
  };
}
/** skin weights along a bone chain by projecting onto Y */
const chainSkin = (sk, names) => (p) => { const y = p[1]; for (let i = 0; i < names.length - 1; i++) { const a = sk.at(names[i])[1], b = sk.at(names[i + 1])[1], ma = i ? (a + b) / 2 : a; if (y > b) { const t = clamp((a - y) / (a - b)); return [[names[i], 1 - t], [names[i + 1], t]]; } } return [[names[names.length - 1], 1]]; };

/* ───────────────────────────── FROSTGUARD ───────────────────────────── */
function guardDef() {
  const sk = new Skel(withR([['root', null, Z3], ['hips', 'root', [0, 1.18, 0]], ['spine', 'hips', [0, 1.36, 0]], ['chest', 'spine', [0, 1.6, -0.01]], ['neck', 'chest', [0, 1.98, 0]], ['head', 'neck', [0, 2.07, 0.03]], ['jaw', 'head', [0, 2.06, 0.05]], ['shL', 'chest', [0.31, 1.88, -0.01]], ['elL', 'shL', [0.43, 1.54, -0.05]], ['wrL', 'elL', [0.5, 1.24, 0.05]], ['weapon', 'chest', [-0.53, 1.125, 0.09]], ['hpL', 'hips', [0.13, 1.13, 0]], ['knL', 'hpL', [0.165, 0.63, 0.035]], ['anL', 'knL', [0.175, 0.13, -0.03]], ['cp1', 'chest', [0, 1.85, -0.2]], ['cp2', 'cp1', [0, 1.45, -0.25]], ['cp3', 'cp2', [0, 1.0, -0.28]], ['cp4', 'cp3', [0, 0.6, -0.3]], ['lc1', 'hips', [0, 1.08, 0.17]], ['lc2', 'lc1', [0, 0.75, 0.2]]]));
  const body = new Build(sk), met = new Build(sk), cloth = new Build(sk), ice = new Build(sk), J = (n) => sk.at(n), flesh = hex(0x4f5a60), steel = hex(0x7a8793), dark = hex(0x545e69), brass = hex(0x7a6a4a), R = rng(404);
  body.sculpt(humanPrims(sk, 0.175, 1.05, 0.92), { cell: 0.031, tau: 0.03, keep: 0.16, color: flesh, disp: (x, y, z) => 0.006 * noise3(x * 22, y * 14, z * 22), paint: (c, p) => mulc(p[1] < 1.1 || (Math.abs(p[0]) < 0.27 && p[1] < 1.85) ? hex(0x23272c) : c, 0.8 + 0.35 * fbm3(p[0] * 9, p[1] * 9, p[2] * 9)) });
  skull(body, [0, 2.165, 0.05], 0.112, 0.0125, hex(0x6f7a7a), { keep: 0.28 });
  for (const s of [1, -1]) { const L = s > 0 ? 'L' : 'R', wr = J('wr' + L), d = sub(wr, J('el' + L)); met.sculpt(fistPrims(wr, d, 'wr' + L, 0.115, 0.021, s), { cell: 0.0155, tau: 0.01, keep: 0.24, color: mulc(dark, 1.15), paint: (c, p, n) => mulc(c, 0.85 + 0.4 * noise3(p[0] * 40, p[1] * 40, p[2] * 40)) }); }
  const wear = (c) => (p, u, v) => { const n = fbm3(p[0] * 8, p[1] * 8, p[2] * 8), e = Math.max(0, Math.abs(v - 0.5) * 2 - 0.75) * 1.6; return mulc(mixc(c, mulc(steel, 1.5), e * 0.5), 0.82 + 0.4 * n); };
  // cuirass: muscled breastplate with keel, faulds below
  met.wrap([0, 1.93, 0], [0, 1.4, 0.01], (v, a) => { const c = Math.cos(a), w = lerp(0.205, 0.17, smoothstep(0.35, 1, v)) * (v < 0.14 ? lerp(0.62, 1, Math.sqrt(v / 0.14)) : 1), pec = 0.026 * Math.exp(-(((v - 0.33) / 0.2) ** 2)) * Math.exp(-(((Math.abs(a) - 0.5) / 0.38) ** 2)), keel = 0.022 * Math.max(0, c) ** 40 * smoothstep(0, 0.3, v); return w + pec + keel + 0.004 * noise3(a * 2, v * 6, 3) + 0.005 * Math.abs(Math.sin(a * 7)) * smoothstep(0.5, 0.75, v) * Math.max(0, c) + (v > 0.93 ? 0.012 : 0); }, 28, 12, { sx: 1.36, sz: 1.0, skinFn: (p) => { const t = smoothstep(1.62, 1.42, p[1]); return [['chest', 1 - t], ['spine', t]]; }, colorFn: wear(steel), rim: 0.011, rimColor: mulc(brass, 0.9) });
  for (let i = 0; i < 4; i++) met.wrap([0, 1.42 - i * 0.075, 0.005], [0, 1.32 - i * 0.075, 0.005], (v) => 0.172 + i * 0.012 + v * 0.03, 20, 1, { sx: 1.33, sz: 1.0, skinFn: () => [['spine', clamp(1 - i * 0.4)], ['hips', clamp(i * 0.4)]], colorFn: wear(i % 2 ? steel : mulc(steel, 0.85)), rim: 0.007, rimEdges: 'b', rimColor: mulc(steel, 1.3) });
  met.wrap([0, 2.05, 0.0], [0, 1.9, 0], (v, a) => 0.115 + v * v * 0.08 + 0.012 * noise3(a, v, 1), 20, 4, { sx: 1.25, skinFn: (p, u, v) => [['neck', 1 - v], ['chest', v]], colorFn: wear(dark), rim: 0.01, rimEdges: 't', rimColor: steel });
  // helm: open-faced, nasal guard, brow ridge, cheek plates, crest spikes
  const hc = [0, 2.175, 0.03], dome = (v, a) => { const y = 1 - v * 1.02; return 0.137 * Math.sqrt(Math.max(0.0004, 1 - y * y * 0.98)) + 0.006 * Math.max(0, Math.cos(a * 2)) ** 8 * v; };
  met.wrap(add(hc, [0, 0.155, 0]), add(hc, [0, 0.0, 0]), dome, 26, 7, { sx: 0.94, sz: 1.1, skin: 'head', colorFn: wear(steel), rim: 0.0115, rimEdges: 'b', rimColor: brass });
  met.wrap(add(hc, [0, 0.01, 0]), add(hc, [0, -0.17, -0.005]), (v, a) => 0.138 + 0.03 * v * v * smoothstep(1.4, 3, Math.abs(a)) - 0.012 * v, 18, 6, { arc: [0.72, TAU - 0.72], sx: 0.95, sz: 1.08, skin: 'head', colorFn: wear(mulc(steel, 0.85)), rim: 0.008, rimColor: brass });
  met.patch(2, 6, (u, v) => { const x = (u - 0.5) * (0.034 - 0.012 * v + (v > 0.85 ? 0.012 : 0)); return [x, hc[1] + 0.02 - v * 0.115, hc[2] + 0.152 - Math.abs(u - 0.5) * 0.018 + 0.008 * v]; }, { out: hc, skin: 'head', colorFn: wear(steel) });
  met.patch(1, 10, (u, v) => { const a = lerp(-0.45, 2.3, v); return [(u - 0.5) * 0.02 * (1), hc[1] + Math.cos(a) * (0.157 + 0.028), hc[2] + 0.0 - Math.sin(a) * (0.15 + 0.03)]; }, { out: hc, skin: 'head', color: brass });
  for (const s of [1, -1]) {
    const L = s > 0 ? 'L' : 'R', sh = J('sh' + L), el = J('el' + L), wr = J('wr' + L), hp = J('hp' + L), kn = J('kn' + L), an = J('an' + L), oD = nrm([s * 0.75, 0.62, 0]);
    met.tube([add(hc, [s * 0.12, 0.05, 0.02]), add(hc, [s * 0.2, 0.08, 0.03]), add(hc, [s * 0.255, 0.17, 0.02]), add(hc, [s * 0.24, 0.29, -0.01])], [0.03, 0.026, 0.017, 0.001], { sides: 7, skin: 'head', colorFn: (t) => mixc(hex(0x4d4538), hex(0xa39a82), t), wob: 0.12 });
    // pauldrons: three lapping lames + spikes
    for (let i = 2; i >= 0; i--) { const c0 = add(add(sh, oD, 0.105 - i * 0.012), [s * i * 0.03, -i * 0.058, 0]), c1 = add(c0, oD, -0.16); met.wrap(c0, c1, (v) => (0.172 - i * 0.012) * Math.sqrt(Math.min(1, v * 1.25 + 0.0001)) * (1 + 0.05 * v), 18, 6, { front: [0, 0, 1], sx: 1.02, sz: 0.98, skin: i ? [['sh' + L, 0.55 + i * 0.2], ['chest', 0.45 - i * 0.2]] : [['chest', 0.6], ['sh' + L, 0.4]], colorFn: wear(i % 2 ? mulc(steel, 0.8) : steel), rim: 0.0095, rimEdges: 'b', rimColor: i ? mulc(steel, 1.25) : brass }); }
    for (let i = 0; i < 4; i++) ice.crystal(add(add(sh, oD, 0.075), [s * (0.02 + (i % 2) * 0.05), 0.02 - i * 0.012, (i - 1.5) * 0.075]), [s * (0.6 + R() * 0.4), 0.9, (i - 1.5) * 0.35], 0.24 - Math.abs(i - 1.4) * 0.05, 0.034, { skin: [['chest', 0.6], ['sh' + L, 0.4]], rnd: R, glow: 0.3 });
    // arms: rerebrace, elbow cop, vambrace
    met.wrap(lp(sh, el, 0.42), lp(sh, el, 0.86), (v) => 0.083 - v * 0.012, 12, 3, { skin: 'sh' + L, colorFn: wear(dark) }); met.wrap(add(el, [s * 0.062, 0.0, -0.035]), add(el, [-s * 0.03, 0, 0.01]), (v) => 0.086 * Math.sqrt(Math.min(1, v * 1.4 + 0.0001)), 12, 4, { skin: [['sh' + L, 0.4], ['el' + L, 0.6]], colorFn: wear(steel), rim: 0.006, rimEdges: 'b', rimColor: brass });
    met.wrap(lp(el, wr, 0.16), lp(el, wr, 1.02), (v, a) => lerp(0.083, 0.062, smoothstep(0, 0.8, v)) + 0.016 * smoothstep(0.82, 1, v) + 0.008 * Math.max(0, Math.cos(a - s * 1.57)) ** 10, 13, 4, { skin: 'el' + L, colorFn: wear(steel), rim: 0.0075, rimColor: brass });
    // legs: tasset, cuisse, knee cop, greave, sabaton
    met.wrap([hp[0] + s * 0.03, 1.15, 0.03], [hp[0] + s * 0.055, 0.83, 0.05], (v) => 0.142 - v * 0.012 + 0.02 * v * v, 10, 6, { arc: s > 0 ? [-0.55, 2.1] : [-2.1, 0.55], skin: [['hips', 0.45], ['hp' + L, 0.55]], colorFn: wear(mulc(steel, 0.9)), rim: 0.0085, rimColor: brass });
    met.wrap(lp(hp, kn, 0.45), lp(hp, kn, 0.93), (v) => 0.128 - v * 0.03, 14, 3, { skin: 'hp' + L, colorFn: wear(dark) }); met.wrap(add(kn, [0, 0.01, 0.112]), add(kn, [0, 0, 0.0]), (v) => 0.094 * Math.sqrt(Math.min(1, v * 1.3 + 0.0001)), 14, 4, { front: [0, 1, 0], sx: 0.92, sz: 1.15, skin: [['hp' + L, 0.4], ['kn' + L, 0.6]], colorFn: wear(steel), rim: 0.007, rimEdges: 'b', rimColor: brass });
    met.wrap(lp(kn, an, 0.12), lp(kn, an, 0.99), (v, a) => 0.09 + 0.018 * Math.sin(Math.min(1, v * 1.5) * Math.PI) - v * 0.012 + 0.018 * smoothstep(0.86, 1, v) + 0.012 * Math.max(0, Math.cos(a)) ** 16, 14, 5, { sz: 1.08, skin: 'kn' + L, colorFn: wear(steel), rim: 0.0075, rimColor: brass });
    met.sculpt([{ b: 'an' + L, a: [an[0], 0.095, -0.07], r: 0.075, k: 0.04 }, { b: 'an' + L, a: [an[0], 0.1, -0.02], e: [an[0] + s * 0.012, 0.055, 0.17], r: 0.078, r2: 0.05, s: [1.0, 1, 1], k: 0.04 }, { b: 'an' + L, a: [an[0], 0.03, -0.09], e: [an[0] + s * 0.014, 0.028, 0.2], r: 0.032, r2: 0.03, s: [2, 1, 1], k: 0.02 }], { cell: 0.026, keep: 0.3, color: steel, disp: (x, y, z) => 0.006 * Math.abs(Math.sin(z * 55)) * (y > 0.05 ? 1 : 0), paint: (c, p) => mulc(c, 0.75 + 0.3 * noise3(p[0] * 30, p[1] * 30, p[2] * 30)) });
  }
  met.tube(Array.from({ length: 17 }, (_, i) => { const a = (i / 16) * TAU; return [Math.sin(a) * 0.262, 1.145, Math.cos(a) * 0.2]; }), () => 0.026, { sides: 5, cap: false, skin: 'hips', color: hex(0x2c2119) }); met.ball([0, 1.145, 0.205], 0.05, { nu: 10, nv: 6, skin: 'hips', color: brass });
  // great axe (grip at right fist, haft along +Z, edge toward -Y)
  const g = J('weapon'), W = (x, y, z) => [g[0] + x, g[1] + y, g[2] + z], Zs = Array.from({ length: 13 }, (_, i) => -0.62 + i * 0.13);
  met.tube(Zs.map((z) => W(0, 0, z)), (t) => 0.0195 + 0.003 * Math.sin(t * 60), { sides: 7, skin: 'weapon', color: hex(0x33261c) }); for (const z of [-0.62, -0.3, 0.3, 0.55, 0.62, 0.93]) met.tube([W(0, 0, z - 0.018), W(0, 0, z), W(0, 0, z + 0.018)], [0.024, 0.03, 0.024], { sides: 8, skin: 'weapon', color: brass }); met.tube([W(0, 0, 0.93), W(0, 0, 1.02), W(0, 0, 1.2)], [0.028, 0.02, 0.001], { sides: 6, skin: 'weapon', color: steel });
  for (const f of [1, -1]) for (const [dir, big] of [[-1, 1], [1, 0.52]]) met.patch(16, 5, (u, v) => { const a = lerp(-1, 1, u), nick = 0.012 * Math.max(0, noise3(u * 14, dir * 3, 2)) * v, y = lerp(0.015, big * (0.36 - 0.1 * a * a + 0.03 * a) - nick, v), z = 0.77 + lerp(a * 0.095, a * 0.36 * big + (a < 0 ? -0.05 * a * a : 0.0), v ** 1.35); return W(f * lerp(0.021, 0.0006, v < 0.8 ? v * 0.75 : lerp(0.6, 1, (v - 0.8) / 0.2)), dir * y, z); }, { out: W(-f * 0.4, dir * 0.15, 0.77), skin: 'weapon', colorFn: (p, u, v) => mulc(mixc(dark, hex(0xa9bfd0), smoothstep(0.62, 0.95, v)), 0.85 + 0.35 * fbm3(p[0] * 9, p[1] * 14, p[2] * 14)), glow: (u, v) => 0.32 * smoothstep(0.82, 1, v) });
  for (let i = 0; i < 6; i++) ice.crystal(W((i % 2 ? 1 : -1) * 0.02, -0.06 - R() * 0.12, 0.62 + i * 0.06), [(i % 2 ? 1 : -1) * 0.7, -0.5, (i - 2.5) * 0.3], 0.1 + R() * 0.06, 0.022, { skin: 'weapon', rnd: R, glow: 0.5 });
  // icicles, beard of frost, cape, loincloth, fur collar
  for (let i = 0; i < 9; i++) { const a = (i - 4) * 0.3; ice.crystal([Math.sin(a) * 0.062, 2.012 - Math.abs(i - 4) * -0.008, 0.045 + Math.cos(a) * 0.075], [Math.sin(a) * 0.25, -1, 0.12], 0.17 - Math.abs(i - 4) * 0.018 + R() * 0.03, 0.015, { skin: 'jaw', rnd: R, sides: 4, glow: 0.12 }); }
  for (const s of [1, -1]) { const L = s > 0 ? 'L' : 'R'; for (let i = 0; i < 3; i++) ice.crystal(add(lp(J('el' + L), J('wr' + L), 0.3 + i * 0.22), [s * 0.06, 0, -0.02]), [s * 1, 0.5, -0.6], 0.13 - i * 0.02, 0.02, { skin: 'el' + L, rnd: R, glow: 0.25 }); for (let i = 0; i < 4; i++) ice.crystal([s * (0.12 + i * 0.045), 0.86 - (i % 2) * 0.03, 0.17 - i * 0.03], [0, -1, 0.1], 0.1 + R() * 0.06, 0.012, { skin: [['hips', 0.45], ['hp' + L, 0.55]], rnd: R, sides: 4 }); }
  const cs = chainSkin(sk, ['cp1', 'cp2', 'cp3', 'cp4']); cloth.patch(18, 10, (u, v) => { const a = lerp(-1.15, 1.15, u), r = 0.27 + 0.1 * v + 0.028 * v * Math.sin(u * 26) + 0.012 * Math.sin(u * 53) * v; return [Math.sin(a) * r * 1.12, 1.95 - 1.62 * v - 0.05 * (1 - v) * Math.abs(a), -Math.cos(a) * r * lerp(0.66, 0.8, v) - 0.02 - 0.05 * v]; }, { out: (p) => [0, p[1], 0.1], skinFn: (p, u, v) => (v < 0.06 ? 'chest' : cs(p)), colorFn: (p, u, v) => mulc(mixc(hex(0x202c3d), hex(0x32475c), v), 0.55 + 0.6 * (0.5 + 0.5 * Math.sin(u * 26))), sway: (u, v) => 0.05 * v * v });
  const ls = chainSkin(sk, ['lc1', 'lc2']); cloth.patch(8, 9, (u, v) => { const x = (u - 0.5) * (0.24 - 0.03 * v); return [x, 1.13 - 0.68 * v, 0.215 - x * x * 1.6 + 0.012 * Math.sin(u * 19) * v]; }, { out: (p) => [0, p[1], 0], skinFn: ls, colorFn: (p, u, v) => mulc(mixc(hex(0x26344a), hex(0x3c5268), v), 0.6 + 0.5 * (0.5 + 0.5 * Math.sin(u * 19))), sway: (u, v) => 0.025 * v * v }); cloth.patch(8, 7, (u, v) => { const x = (u - 0.5) * 0.3; return [x, 1.13 - 0.55 * v, -0.2 + x * x * 1.4]; }, { out: (p) => [0, p[1], 0], skin: 'hips', color: hex(0x202a38), sway: (u, v) => 0.03 * v * v });
  const fur = new Build(sk); { const t = new Build(sk); t.patch(24, 4, (u, v) => { const a = u * TAU, r = lerp(0.13, 0.26, v); return [Math.sin(a) * r * 1.35, 2.01 - v * 0.09 - 0.04 * v * Math.abs(Math.sin(a)), Math.cos(a) * r * 0.86 - 0.01]; }, { closed: 1, out: [0, 1.7, 0], skinFn: (p, u, v) => [['neck', 0.4 * (1 - v)], ['chest', 0.6 + 0.4 * v]], color: [1, 1, 1] }); furCards(t, { i0: 0, i1: t.ix.length }, fur, 150, 3, (p) => [p[0], -0.35, p[2]], () => [0.1, 0.17, 1, 0.42], (p, n, r) => mulc(mixc(hex(0x39424c), hex(0x8b97a1), r), 0.9)); }
  met.decimate(0, 0.45, 5e-7);
  const idle = { wp: [-0.27, -0.2, 0.36], wd: [-0.55, 0.6, 0.5], we: [-0.3, -0.5, 0.6], lg: [1, 0.42, 0], hL: [0.42, -0.4, 0.2] };
  const loco = bipedLoco({ B: 1.25, K: 1, idle, run: [2.2, 3.8], T: [1.05, 0.72], maxL: 1.0, breath: 1.5, hunch: 0.12, extra: (m, v, run, br, tw) => { const t = m.t; m.put('cp1', 0.06 + m.lag * 0.35, 0, 0); m.put('cp2', 0.02 + m.lag * 0.45 + 0.03 * Math.sin(t * 1.7), 0, 0.03 * Math.sin(t * 1.2) - m.turn * 0.04); m.put('cp3', m.lag * 0.45 + 0.05 * Math.sin(t * 1.7 - 0.8) * (1 + v * 2), 0, 0.04 * Math.sin(t * 1.2 - 0.8) - m.turn * 0.05); m.put('cp4', m.lag * 0.35 + 0.07 * Math.sin(t * 1.7 - 1.6) * (1 + v * 2), 0, 0); m.put('lc1', -0.1 * v - Math.abs(tw) * 0.28 * v, 0, 0); m.put('lc2', 0.15 * v + 0.04 * Math.sin(t * 1.9), 0, 0); } });
  const A = (L, S) => ({ up: 'sh' + L, lo: 'el' + L, end: 'wr' + L, pole: [0, 0, -1], poleA: [0.7 * S, -0.75, -0.35] }), Lg = (L, S) => ({ up: 'hp' + L, lo: 'kn' + L, end: 'an' + L, ch: 'fo' + L, pole: [0.14 * S, 0, 1], ball: 0.17 });
  return { skel: sk, height: 2.35, radius: 0.55, arms: [A('L', 1), A('R', -1)], legs: [Lg('L', 1), Lg('R', -1)], weapon: { hand: 0.115, slide: [0.2, 0.55], tip: [0.8, 0.27] }, loco, weaponBase: ['weapon', W(0, 0, 0.35)], weaponTip: ['weapon', W(0, -0.25, 0.95)], actions: bipedActions(1, 1.25, { idle, lie: -0.78 }),
    parts: [[body.geometry(), { tex: 'bone', scale: 4, texAmt: 0.6, rough: 0.7, nrm: 0.9, glow: 0x59d2ff, frost: 0.5, fscale: 7, rim: [0.04, 0.07, 0.1] }], [met.geometry(), { tex: 'darkmetal', scale: 2.2, texAmt: 0.75, rough: 0.46, roughAmt: 0.7, metal: 0.85, nrm: 0.9, double: 1, frost: 0.85, fscale: 6, glow: 0x59d2ff, rim: [0.03, 0.06, 0.09], env: 1.3 }], [fur.geometry(), { fur: 1, double: 1, rough: 0.8, noShadow: 1 }], [cloth.geometry(), { tex: 'cloth', scale: 3, texAmt: 0.65, rough: 0.92, nrm: 0.8, double: 1, cloth: 1, tatter: 0.8, frost: 0.5, fscale: 5, rim: [0.02, 0.04, 0.06] }], [ice.geometry(), iceKind]] };
}

/* ───────────────────────────── JOTUNN ───────────────────────────── */
function jotunnDef() {
  const sk = new Skel(withR([['root', null, Z3], ['hips', 'root', [0, 2.75, 0]], ['spine', 'hips', [0, 3.2, 0]], ['chest', 'spine', [0, 3.8, 0]], ['neck', 'chest', [0, 4.75, 0.16]], ['head', 'neck', [0, 4.98, 0.32]], ['jaw', 'head', [0, 5.06, 0.42]], ['brd1', 'jaw', [0, 4.86, 0.72]], ['brd2', 'brd1', [0, 4.45, 0.82]], ['shL', 'chest', [1.0, 4.55, 0]], ['elL', 'shL', [1.52, 3.5, -0.12]], ['wrL', 'elL', [1.76, 2.55, 0.18]], ['weapon', 'chest', [-1.84, 2.19, 0.29]], ['hpL', 'hips', [0.42, 2.62, 0]], ['knL', 'hpL', [0.55, 1.46, 0.12]], ['anL', 'knL', [0.58, 0.32, -0.08]], ['kl1', 'hips', [0, 2.5, 0.5]], ['kl2', 'kl1', [0, 1.8, 0.55]], ['kb1', 'hips', [0, 2.5, -0.45]], ['kb2', 'kb1', [0, 1.8, -0.5]]]));
  const body = new Build(sk), met = new Build(sk), cloth = new Build(sk), ice = new Build(sk), fur = new Build(sk), J = (n) => sk.at(n), R = rng(909);
  const skin = hex(0x5b7288), deep = hex(0x33475c), warm = hex(0x7d8a98), steel = hex(0x4a545f), brass = hex(0x6b5c44);
  const tone = (c, p, n, ao) => { const f = fbm3(p[0] * 1.6, p[1] * 1.6, p[2] * 1.6), g = fbm3(p[0] * 6 + 3, p[1] * 6, p[2] * 6); let k = mixc(skin, deep, smoothstep(-0.1, 0.5, f)); k = mixc(k, warm, 0.35 * smoothstep(0.05, 0.4, g)); k = mixc(k, deep, 0.45 * (1 - ao)); return mulc(k, 0.9 + 0.25 * g + 0.08 * n[1]); };
  const feet = both([{ b: 'anL', a: [0.58, 0.3, -0.14], e: [0.6, 0.2, 0.18], r: 0.2, r2: 0.17, k: 0.12 }, { b: 'anL', a: [0.58, 0.13, -0.24], r: 0.15, k: 0.1 }, { b: 'anL', a: [0.6, 0.17, 0.12], e: [0.63, 0.11, 0.42], r: 0.18, r2: 0.12, s: [1.25, 0.9, 1], k: 0.12 }, ...[[0.45, 0.6, 0.085], [0.565, 0.62, 0.066], [0.665, 0.59, 0.06], [0.755, 0.54, 0.055], [0.83, 0.47, 0.05]].map(([x, z, r]) => ({ b: 'anL', a: [x * 0.6 + 0.24, 0.1, 0.4], e: [x, r * 0.95, z], r: r * 1.05, r2: r, k: 0.04 }))]);
  const extra = both([ // clavicles, serratus, deltoid heads, trapezius slabs, forearm cords, knee caps
    { b: 'chest', a: [0.12, 4.52, 0.44], e: [0.82, 4.68, 0.16], r: 0.07, r2: 0.09, k: 0.12 }, ...[0, 1, 2].map((i) => ({ b: 'chest', a: [0.66 - i * 0.04, 3.95 - i * 0.17, 0.34], e: [0.78 - i * 0.05, 4.05 - i * 0.17, 0.1], r: 0.085, k: 0.06 })), { b: 'shL', a: [1.02, 4.55, 0.24], e: [1.24, 4.05, 0.14], r: 0.22, r2: 0.1, k: 0.07 }, { b: 'shL', a: [1.0, 4.55, -0.26], e: [1.26, 4.08, -0.16], r: 0.2, r2: 0.1, k: 0.07 },
    { b: 'elL', a: [1.6, 3.42, 0.02], e: [1.78, 2.85, 0.16], r: 0.17, r2: 0.08, k: 0.06 }, { b: 'elL', a: [1.44, 3.36, 0.02], e: [1.66, 2.85, 0.18], r: 0.15, r2: 0.07, k: 0.06 }, { b: 'knL', a: [0.55, 1.5, 0.33], r: 0.13, s: [1, 1.2, 0.7], k: 0.08 }, { cut: 1, a: [0, 4.45, 0.62], e: [0, 3.3, 0.68], r: 0.035, k: 0.1 }]);
  const fists = [1, -1].flatMap((s) => { const L = s > 0 ? 'L' : 'R', wr = J('wr' + L); return fistPrims(wr, sub(wr, J('el' + L)), 'wr' + L, 0.4, 0.088, s); });
  const rg = body.sculpt(humanPrims(sk, 0.6, 1.5, 0.92, 0.12).concat(feet, extra), { cell: 0.068, tau: 0.1, keep: 0.5, color: skin, disp: (x, y, z) => 0.016 * noise3(x * 5, y * 4, z * 5) + 0.007 * noise3(x * 13, y * 10, z * 13), paint: tone });
  body.sculpt(fists, { cell: 0.042, tau: 0.04, keep: 0.5, color: skin, paint: tone });
  // head
  const h = 0.36, C = [0, 5.32, 0.46], H = (x, y, z) => [C[0] + x * h, C[1] + y * h, C[2] + z * h];
  const face = both([
    { b: 'head', a: H(0.12, 0.2, 0.98), e: H(0.72, 0.3, 0.66), r: 0.2 * h, r2: 0.15 * h, k: 0.12 * h }, { b: 'head', a: H(0.5, -0.34, 0.82), e: H(0.82, -0.2, 0.3), r: 0.2 * h, r2: 0.14 * h, k: 0.12 * h }, { b: 'head', a: H(0.17, -0.44, 1.12), r: 0.12 * h, k: 0.06 * h }, { b: 'head', a: H(0.24, -0.5, 1.02), e: H(0.46, -0.86, 0.8), r: 0.13 * h, r2: 0.1 * h, k: 0.1 * h }, { b: 'jaw', a: H(0.72, -0.5, 0.1), e: H(0.6, -1.05, 0.35), r: 0.24 * h, r2: 0.24 * h, k: 0.15 * h }, { b: 'jaw', a: H(0.6, -1.05, 0.35), e: H(0.2, -1.2, 0.88), r: 0.24 * h, r2: 0.22 * h, k: 0.12 * h }, { b: 'head', a: H(0.98, -0.1, 0.02), e: H(1.08, 0.12, -0.12), r: 0.12 * h, r2: 0.1 * h, s: [0.5, 1.4, 1], k: 0.05 * h },
    { cut: 1, a: H(0.36, -0.04, 1.12), e: H(0.44, -0.06, 0.95), r: 0.19 * h, r2: 0.15 * h, k: 0.12 * h }, { cut: 1, a: H(0.1, -0.52, 1.24), r: 0.045 * h, k: 0.04 * h }, { b: 'head', a: H(0.2, -0.015, 1.07), e: H(0.62, 0.04, 0.9), r: 0.085 * h, k: 0.05 * h }, { b: 'head', a: H(0.24, -0.23, 0.96), e: H(0.56, -0.2, 0.86), r: 0.06 * h, k: 0.05 * h },
  ]).concat([{ b: 'head', a: H(0, 0.3, -0.1), e: H(0, 0.3, 0.2), r: 0.95 * h, r2: 0.88 * h, s: [0.95, 0.95, 1], k: 0.2 * h }, { b: 'head', a: H(0, -0.3, 0.45), e: H(0, -0.62, 0.55), r: 0.62 * h, r2: 0.46 * h, s: [1.05, 1, 0.95], k: 0.2 * h }, { b: 'head', a: H(0, 0.08, 1.0), e: H(0, -0.4, 1.24), r: 0.1 * h, r2: 0.15 * h, k: 0.08 * h }, { b: 'head', a: H(-0.24, -0.76, 1.0), e: H(0.24, -0.76, 1.0), r: 0.085 * h, k: 0.08 * h }, { b: 'jaw', a: H(-0.2, -0.98, 0.98), e: H(0.2, -0.98, 0.98), r: 0.09 * h, k: 0.06 * h }, { b: 'jaw', a: H(0, -1.2, 0.92), r: 0.26 * h, k: 0.12 * h }, { cut: 1, a: H(-0.26, -0.87, 1.12), e: H(0.26, -0.87, 1.12), r: 0.055 * h, k: 0.05 * h }, { b: 'neck', a: [0, 4.75, 0.14], e: H(0, -0.4, 0), r: 0.34, r2: 0.3, k: 0.1 }]);
  body.sculpt(face, { cell: 0.028, tau: 0.025, keep: 0.6, color: skin, disp: (x, y, z) => 0.005 * noise3(x * 16, y * 16, z * 16) + 0.004 * Math.sin(y * 95 + noise3(x * 4, y * 4, z * 4) * 5) * smoothstep(5.38, 5.46, y), paint: (c, p, n, ao) => { const y = (p[1] - C[1]) / h, z = (p[2] - C[2]) / h, x = Math.abs(p[0]) / h; let k = tone(c, p, n, ao); const e = Math.hypot(x - 0.38, y + 0.05) / 0.42; if (z > 0.5) k = mixc(mulc(deep, 0.35), k, smoothstep(0.45, 1.1, e)); if (z > 0.75 && y < -0.72 && y > -1.02 && x < 0.34) k = mixc(k, hex(0x2b3040), 0.6); return k; } });
  for (const s of [1, -1]) body.ball(H(s * 0.385, -0.1, 0.92), 0.125 * h, { nu: 10, nv: 7, skin: 'head', color: hex(0x1a4a70), glow: () => 1.7 });
  for (let i = 0; i < 8; i++) { const a = (i - 3.5) * 0.17; body.tube([H(Math.sin(a) * 0.52, -0.92 - (i % 7 === 0 ? 0.02 : 0), 0.52 + Math.cos(a) * 0.48), H(Math.sin(a) * 0.5, -0.8, 0.52 + Math.cos(a) * 0.48)], [0.05 * h, 0.035 * h], { sides: 4, skin: 'jaw', color: hex(0x9a9684) }); }
  // hair & frozen beard: curved strands turning to ice
  const icy = (t) => mixc(hex(0x4d6880), hex(0xbfe2f4), t ** 1.3);
  for (let i = 0; i < 46; i++) { const u = (i + R() * 0.6) / 46, a = (u - 0.5) * 3.4, row = i % 3, p0 = H(Math.sin(a) * (0.78 - row * 0.06), -1.0 + 0.55 * Math.min(1, Math.abs(a) / 1.7) ** 2 - row * 0.12, 0.32 + Math.cos(a) * (0.72 - row * 0.1)), L = (1.15 - 0.55 * Math.abs(a) / 1.7) * (0.75 + R() * 0.45), dx = Math.sin(a) * 0.16 - p0[0] * 0.35 * L, w = 0.05 + R() * 0.028, cv = (R() - 0.5) * 0.12; ice.tube([p0, add(p0, [Math.sin(a) * 0.09, -0.2 * L, 0.11 * Math.cos(a)]), add(p0, [dx * 0.6 + cv, -0.52 * L, 0.15]), add(p0, [dx, -0.8 * L, 0.13]), add(p0, [dx * 1.1 - cv, -1.02 * L, 0.1])], [w, w * 1.1, w * 0.85, w * 0.5, 0.002], { sides: 5, wob: 0.3, colorFn: (t) => mulc(icy(t), 0.72 + 0.28 * Math.sin(i * 7.3)), skinFn: (t) => (t < 0.3 ? 'jaw' : t < 0.6 ? [['brd1', 1]] : [['brd1', 0.4], ['brd2', 0.6]]) }); }
  for (const s of [1, -1]) { for (let i = 0; i < 4; i++) ice.tube([H(s * (0.12 + i * 0.05), -0.68, 1.14 - i * 0.05), H(s * (0.4 + i * 0.05), -0.78 - i * 0.06, 1.1 - i * 0.06), H(s * (0.55 + i * 0.05), -1.25 - i * 0.1, 1.05), H(s * (0.5 + i * 0.07), -1.75 - i * 0.12, 1.08)], [0.03, 0.045, 0.034, 0.002], { sides: 5, wob: 0.25, colorFn: icy, skinFn: (t) => (t < 0.4 ? 'head' : 'jaw') }); for (let i = 0; i < 5; i++) ice.tube([H(s * (0.12 + i * 0.13), 0.24 + (i % 2) * 0.03, 1.16 - i * 0.07), H(s * (0.24 + i * 0.13), 0.3, 1.2 - i * 0.1), H(s * (0.36 + i * 0.14), 0.26 + i * 0.03, 1.12 - i * 0.12)], [0.02, 0.026, 0.001], { sides: 4, color: icy(0.5), skin: 'head' }); }
  for (let i = 0; i < 22; i++) { const a = Math.PI + (i / 21 - 0.5) * 3.3, p0 = H(Math.sin(a) * 0.92, 0.0, Math.cos(a) * 0.92), L = 0.75 + R() * 0.35, w = 0.055 + R() * 0.03; ice.tube([p0, add(p0, [Math.sin(a) * 0.12, -0.25 * L, Math.cos(a) * 0.12]), add(p0, [Math.sin(a) * 0.22, -0.65 * L, Math.cos(a) * 0.2]), add(p0, [Math.sin(a) * 0.28, -L, Math.cos(a) * 0.3])], [w, w * 1.1, w * 0.7, 0.002], { sides: 5, wob: 0.3, colorFn: icy, skinFn: (t) => (t < 0.5 ? 'head' : [['neck', 0.5], ['chest', 0.5]]) }); }
  // armour
  const wear = (c) => (p, u, v) => { const n = fbm3(p[0] * 3, p[1] * 3, p[2] * 3), e = Math.max(0, Math.abs(v - 0.5) * 2 - 0.7) * 1.4; return mulc(mixc(c, mulc(steel, 1.8), e * 0.5), 0.8 + 0.45 * n); };
  const hc = H(0, 0.46, 0.04); met.wrap(add(hc, [0, 0.41, 0]), add(hc, [0, -0.02, 0]), (v, a) => 0.395 * Math.sqrt(Math.max(0.0004, 1 - (1 - v) ** 2)) + 0.012 * noise3(a * 3, v * 5, 1), 30, 8, { sx: 1.0, sz: 1.12, skin: 'head', colorFn: wear(steel), rim: 0.035, rimEdges: 'b', rimColor: brass });
  for (const q of [0, Math.PI / 2, -Math.PI / 2]) met.tube(Array.from({ length: 8 }, (_, i) => { const a = (i / 7) * 1.55; return [hc[0] + Math.sin(q) * Math.sin(a) * 0.41, hc[1] - 0.01 + Math.cos(a) * 0.425, hc[2] + Math.cos(q) * Math.sin(a) * 0.45]; }), () => 0.032, { sides: 5, skin: 'head', color: brass });
  met.patch(4, 6, (u, v) => { const x = (u - 0.5) * (0.12 - 0.05 * v); return [x, hc[1] + 0.02 - v * 0.21, hc[2] + 0.475 - Math.abs(u - 0.5) * 0.07 + 0.045 * v]; }, { out: hc, skin: 'head', colorFn: wear(steel), rim: 0.014, rimColor: brass });
  for (const s of [1, -1]) {
    const L = s > 0 ? 'L' : 'R', sh = J('sh' + L), el = J('el' + L), wr = J('wr' + L), kn = J('kn' + L), an = J('an' + L);
    const hp0 = add(hc, [s * 0.33, 0.1, 0.02]), pts = [hp0, add(hp0, [s * 0.24, 0.02, 0.0]), add(hp0, [s * 0.47, 0.13, 0.05]), add(hp0, [s * 0.61, 0.37, 0.13]), add(hp0, [s * 0.6, 0.64, 0.25]), add(hp0, [s * 0.5, 0.84, 0.38])]; met.tube(pts, (t) => (0.135 * (1 - t) ** 0.8 + 0.002) * (1 + 0.07 * Math.sin(t * 60)), { sides: 10, skin: 'head', colorFn: (t) => mixc(hex(0x3a332b), hex(0x9c927c), t) }); met.tube([add(hp0, [-s * 0.02, 0, 0]), add(hp0, [s * 0.09, 0.005, 0])], [0.165, 0.15], { sides: 12, skin: 'head', color: brass });
    // ice pauldron: crystal mass
    for (let i = 0; i < 17; i++) { const a = R() * TAU, q = Math.sqrt(R()) * 0.42, up = R(); ice.crystal(add(sh, [s * (0.02 + up * 0.18) + Math.cos(a) * q * 0.75, 0.24 - q * 0.35, Math.sin(a) * q * 1.15]), [s * (0.45 + Math.cos(a) * 0.6), 1.0, Math.sin(a) * 0.8], (0.85 - q * 0.9) * (0.7 + R() * 0.6), 0.13 + R() * 0.07, { skin: [['chest', 0.5], ['sh' + L, 0.5]], rnd: R, sides: 6, glow: 0.3 }); }
    for (let i = 0; i < 9; i++) { const t = 0.3 + (i % 5) * 0.14, sd = i < 5 ? 1 : -1; ice.crystal(add(lp(el, wr, t), [s * 0.17, 0, sd * 0.1 - 0.05]), [s * 1, 0.55, sd * 0.5 - 0.3], 0.36 - Math.abs(t - 0.5) * 0.4 + R() * 0.1, 0.075, { skin: 'el' + L, rnd: R, glow: 0.3 }); }
    met.wrap(lp(el, wr, 0.5), lp(el, wr, 1.0), (v) => 0.235 - 0.03 * v + 0.012 * Math.sin(v * 20), 16, 5, { skin: 'el' + L, colorFn: wear(mulc(steel, 0.9)), rim: 0.025, rimColor: brass });
    met.wrap(lp(kn, an, 0.2), lp(kn, an, 0.9), (v, a) => 0.29 + 0.03 * Math.sin(v * 3.1) - 0.05 * v + 0.03 * Math.max(0, Math.cos(a)) ** 12, 18, 6, { sz: 1.08, skin: 'kn' + L, colorFn: wear(steel), rim: 0.026, rimColor: brass }); for (let i = 0; i < 6; i++) ice.crystal(add(lp(kn, an, 0.12 + i * 0.13), [((i % 2) - 0.5) * 0.18, 0, 0.27]), [((i % 2) - 0.5) * 0.8, 0.9, 0.8], 0.34 - i * 0.03, 0.075, { skin: 'kn' + L, rnd: R, glow: 0.25 });
    for (let i = 0; i < 3; i++) ice.crystal(add(wr, [s * (0.12), -0.2 - i * 0.03, 0.18 - i * 0.13]), [s * 1, 0.1, 0.2 - i * 0.2], 0.2, 0.05, { skin: 'wr' + L, rnd: R, glow: 0.3 });
  }
  for (let i = 0; i < 12; i++) ice.crystal([(R() - 0.5) * 0.5, 4.75 - i * 0.14, -0.52 - 0.12 * Math.sin((i / 11) * 3.1)], [(R() - 0.5) * 0.8, 0.8, -1], 0.62 - Math.abs(i - 3) * 0.045, 0.1, { skin: i < 7 ? 'chest' : 'spine', rnd: R, glow: 0.35 });
  // belt, straps, kilt
  const ring = (y, rx, rz, r, sk0, c, z0 = 0) => met.tube(Array.from({ length: 25 }, (_, i) => { const a = (i / 24) * TAU; return [Math.sin(a) * rx, y, Math.cos(a) * rz + z0]; }), () => r, { sides: 6, cap: false, skin: sk0, color: c }); ring(2.72, 0.69, 0.6, 0.075, 'hips', hex(0x2a2018), 0.02); ring(2.6, 0.7, 0.61, 0.06, 'hips', hex(0x33271d), 0.02); met.ball([0, 2.67, 0.63], 0.17, { nu: 14, nv: 8, sz: 0.5, skin: 'hips', color: brass }); ice.crystal([0, 2.6, 0.7], [0, 1, 0.15], 0.2, 0.07, { skin: 'hips', rnd: R, both: 1, glow: 0.9 });
  met.tube(Array.from({ length: 17 }, (_, i) => { const t = i / 16, a = lerp(-0.95, 2.35, t); return [lerp(0.86, -0.72, t) , lerp(4.5, 2.85, t), Math.sin(lerp(0.35, 2.75, t)) * 0.44 + 0.24]; }), () => 0.065, { sides: 5, flat: 0.45, skinFn: (t) => (t < 0.5 ? 'chest' : 'spine'), color: hex(0x2c2119) });
  const kf = chainSkin(sk, ['kl1', 'kl2']), kb = chainSkin(sk, ['kb1', 'kb2']); for (const [f, ks, z] of [[1, kf, 0.6], [-1, kb, 0.58]]) cloth.patch(16, 12, (u, v) => { const x = (u - 0.5) * 2, a = x * 1.35, r = 1 + 0.12 * v; return [Math.sin(a) * 0.74 * r, 2.62 - (1.3 - 0.3 * Math.abs(x)) * v, f * Math.cos(a) * z * r + 0.02 + 0.035 * Math.sin(u * 31) * v]; }, { out: (p) => [0, p[1], 0], skinFn: ks, colorFn: (p, u, v) => mulc(mixc(hex(0x3a3029), hex(0x4a4a4c), v), 0.65 + 0.5 * (0.5 + 0.5 * Math.sin(u * 31))), sway: (u, v) => 0.05 * v * v });
  const t = new Build(sk); t.patch(30, 4, (u, v) => { const a = u * TAU, r = lerp(0.36, 0.86, v); return [Math.sin(a) * r * 1.25, 4.9 - v * 0.22 - 0.05 * Math.abs(Math.sin(a)) * v - (Math.cos(a) > 0 ? 0.32 * v * Math.cos(a) : 0), Math.cos(a) * r * 0.7 + 0.06]; }, { closed: 1, out: [0, 3.8, 0], skin: 'chest', color: [1, 1, 1] }); t.wrap([0, 2.68, 0.01], [0, 2.4, 0.01], (v) => 0.62 + v * 0.1, 24, 3, { sx: 1.16, skin: 'hips', color: [1, 1, 1] });
  furCards(t, { i0: 0, i1: t.ix.length }, fur, 760, 3, (p) => (p[1] > 4 ? [p[0], -0.6, p[2]] : [p[0] * 0.2, -1, p[2] * 0.2]), () => [0.26, 0.42, 1, 0.38], (p, n, r) => mulc(mixc(hex(0x39404a), hex(0x98a4ae), r * r), 0.9));
  // ice hammer: rough-hewn glacier block bound in iron
  const g = J('weapon'), W = (x, y, z) => [g[0] + x, g[1] + y, g[2] + z]; met.tube(Array.from({ length: 16 }, (_, i) => W(0.012 * Math.sin(i * 2), 0.012 * Math.cos(i * 1.7), -1.5 + i * 0.225)), (q) => 0.085 + 0.008 * Math.sin(q * 50), { sides: 9, skin: 'weapon', colorFn: (q) => mulc(hex(0x3a2c20), 0.8 + 0.4 * noise3(q * 20, 1, 1)) }); for (const z of [-1.5, -0.9, 0.35, 0.95, 1.35]) met.tube([W(0, 0, z - 0.06), W(0, 0, z), W(0, 0, z + 0.06)], [0.1, 0.125, 0.1], { sides: 10, skin: 'weapon', color: brass });
  const hz = 1.95, faces = []; for (const [n, r] of [[[1, 0, 0], 0.4], [[-1, 0, 0], 0.4], [[0, 0, 1], 0.44], [[0, 0, -1], 0.44], [[0, 1, 0], 0.86], [[0, -1, 0], 0.86]]) faces.push([nrm(add(n, [R() * 0.16 - 0.08, R() * 0.16 - 0.08, R() * 0.16 - 0.08])), r]); for (const x of [1, -1]) for (const y of [1, -1]) for (const z of [1, -1]) faces.push([nrm([x * (0.7 + R() * 0.5), y * (0.5 + R() * 0.4), z * (0.7 + R() * 0.5)]), 0.72 + R() * 0.1]); for (const x of [1, -1]) for (const z of [1, -1]) faces.push([nrm([x, (R() - 0.5) * 0.3, z]), 0.49 + R() * 0.05]);
  ice.sculpt([{ b: 'weapon', a: W(0, 0, hz), r: 0.9, poly: faces }], { cell: 0.075, keep: 0.4, color: hex(0x86b9d6), disp: (x, y, z) => 0.03 * noise3(x * 3.1, y * 3.1, z * 3.1), paint: (c, p) => mulc(mixc(hex(0x4c86ab), hex(0xc4e6f6), 0.5 + 0.5 * fbm3(p[0] * 2.5, p[1] * 2.5, p[2] * 2.5)), 0.9) });
  for (const y of [0.42, -0.42]) met.patch(20, 2, (u, v) => { const a = u * TAU, c = Math.cos(a), s = Math.sin(a), q = 1 / Math.max(Math.abs(c) / 0.43, Math.abs(s) / 0.47, (Math.abs(c) + Math.abs(s)) / 0.72); return W(c * q, y + (v - 0.5) * 0.17, hz + s * q); }, { closed: 1, out: W(0, y, hz), skin: 'weapon', colorFn: wear(steel), rim: 0.022, rimColor: brass });
  for (let i = 0; i < 22; i++) { const s = i % 2 ? 1 : -1, a = R() * TAU, q = R() * 0.3; ice.crystal(W(Math.cos(a) * q, s * 0.74, hz + Math.sin(a) * q), [Math.cos(a) * 0.55 * q * 3, s, Math.sin(a) * 0.55 * q * 3], 0.22 + R() * 0.3, 0.1, { skin: 'weapon', rnd: R, glow: 0.55 }); } for (let i = 0; i < 6; i++) ice.crystal(W((R() - 0.5) * 0.4, (R() - 0.5) * 0.7, hz + 0.36), [(R() - 0.5) * 0.7, (R() - 0.5) * 0.7, 1], 0.3 + R() * 0.25, 0.1, { skin: 'weapon', rnd: R, glow: 0.4 });
  const idle = { wp: [-1.42, -1.42, 0.75], wd: [-0.3, -0.24, 0.88], we: [0, -1, -0.4], lg: [0, 1.1, 0], hL: [1.42, -1.25, 0.5] };
  const loco = bipedLoco({ B: 2.6, K: 2.8, idle, run: [4.0, 6.5], T: [1.9, 1.15], maxL: 2.3, breath: 1.05, hunch: 0.14, up: 0.5, upW: 0.25, extra: (m, v, run, br, tw) => { const q = m.t; m.put('brd1', -0.1 + 0.05 * Math.sin(q * 1.3) + 0.08 * tw * v, 0, 0.04 * Math.sin(q * 0.9)); m.put('brd2', 0.06 * Math.sin(q * 1.3 - 0.8), 0, 0.05 * Math.sin(q * 0.9 - 0.8)); m.put('kl1', -0.12 * v - 0.25 * Math.abs(tw) * v, 0, 0.05 * tw * v); m.put('kl2', 0.12 * v + 0.03 * br, 0, 0); m.put('kb1', 0.12 * v + 0.2 * Math.abs(tw) * v, 0, 0); m.put('kb2', 0.1 * v, 0, 0); } });
  const A = (L, S) => ({ up: 'sh' + L, lo: 'el' + L, end: 'wr' + L, pole: [0, 0, -1], poleA: [0.85 * S, -0.55, -0.45] }), Lg = (L, S) => ({ up: 'hp' + L, lo: 'kn' + L, end: 'an' + L, ch: 'fo' + L, pole: [0.2 * S, 0, 1], ball: 0.45 });
  const acts = bipedActions(2.55, 2.6, { idle, lie: -0.76 });
  return { skel: sk, height: 6.0, radius: 1.5, flinch: 0.35, arms: [A('L', 1), A('R', -1)], legs: [Lg('L', 1), Lg('R', -1)], weapon: { hand: 0.4, slide: [0.7, 1.35], tip: [1.95, 0.98] }, loco, muzzle: ['wrL', add(J('wrL'), [0.05, -0.55, 0.1])], weaponBase: ['weapon', W(0, 0, 1.2)], weaponTip: ['weapon', W(0, 0, 2.4)], actions: acts,
    parts: [[body.geometry(), { tex: 'skin', scale: 1.1, texAmt: 0.8, rough: 0.62, roughAmt: 0.6, nrm: 1.2, cracks: 1.6, glow: 0x4cc4ff, frost: 0.55, fscale: 2.2, rim: [0.05, 0.09, 0.13], dscale: 2.6 }], [met.geometry(), { tex: 'darkmetal', scale: 0.9, texAmt: 0.8, rough: 0.5, roughAmt: 0.7, metal: 0.8, nrm: 1, double: 1, frost: 0.85, fscale: 2.4, env: 1.3, dscale: 2.6 }], [ice.geometry(), { ...iceKind, scale: 0.6, dscale: 2.6 }], [fur.geometry(), { fur: 1, double: 1, rough: 0.8, noShadow: 1, dscale: 2.6 }], [cloth.geometry(), { tex: 'leather', scale: 1, texAmt: 0.8, rough: 0.85, nrm: 1, double: 1, cloth: 1, tatter: 0.8, frost: 0.5, fscale: 2, dscale: 2.6 }]] };
}

const make = (type, def) => (G) => new Creature(G, type, once(type, def));
export const models = { wolf: make('wolf', wolfDef), wraith: make('wraith', wraithDef), frostguard: make('frostguard', guardDef), jotunn: make('jotunn', jotunnDef) };
