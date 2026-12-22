import * as THREE from 'three';
import { rng, clamp, lerp, smoothstep } from './util.js';

/* ------------------------------------------------------------------ *
 *  Tileable field toolkit (typed arrays; row 0 = v 0 = bottom)
 * ------------------------------------------------------------------ */
const ss = smoothstep;
const hash = (a, b, s) => { let n = Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(s, 1442695041); n = Math.imul(n ^ (n >>> 13), 1274126177); n = Math.imul(n ^ (n >>> 15), 1911520717); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };

/** adds amp * periodic gradient noise into out */
function addPerlin(out, S, fx, fy, amp, seed, ridge) {
  const gx = new Float32Array(fx * fy), gy = new Float32Array(fx * fy);
  for (let j = 0, k = 0; j < fy; j++) for (let i = 0; i < fx; i++, k++) { const a = hash(i, j, seed) * 6.2831853; gx[k] = Math.cos(a); gy[k] = Math.sin(a); }
  const X0 = new Int32Array(S), X1 = new Int32Array(S), FX = new Float32Array(S), UX = new Float32Array(S);
  for (let x = 0; x < S; x++) { const p = (x + 0.5) / S * fx, i = Math.floor(p), t = p - i; X0[x] = i % fx; X1[x] = (i + 1) % fx; FX[x] = t; UX[x] = t * t * t * (t * (t * 6 - 15) + 10); }
  for (let y = 0, o = 0; y < S; y++) {
    const p = (y + 0.5) / S * fy, j = Math.floor(p), ty = p - j, v = ty * ty * ty * (ty * (ty * 6 - 15) + 10), r0 = (j % fy) * fx, r1 = ((j + 1) % fy) * fx, ty1 = ty - 1;
    for (let x = 0; x < S; x++, o++) {
      const tx = FX[x], u = UX[x], a = r0 + X0[x], b = r0 + X1[x], c = r1 + X0[x], d = r1 + X1[x];
      const n0 = gx[a] * tx + gy[a] * ty, n1 = gx[b] * (tx - 1) + gy[b] * ty, n2 = gx[c] * tx + gy[c] * ty1, n3 = gx[d] * (tx - 1) + gy[d] * ty1;
      const m0 = n0 + (n1 - n0) * u, m1 = n2 + (n3 - n2) * u; let n = m0 + (m1 - m0) * v;
      if (ridge) { n = 1 - Math.min(1, Math.abs(n) * 2.2); n *= n; }
      out[o] += n * amp;
    }
  }
  return out;
}
function normalise(f) { let m = 0, q = 0; const n = f.length; for (let i = 0; i < n; i++) m += f[i]; m /= n; for (let i = 0; i < n; i++) { const d = f[i] - m; q += d * d; } const k = 1 / (2.4 * Math.sqrt(q / n) + 1e-9); for (let i = 0; i < n; i++) { const v = (f[i] - m) * k; f[i] = v > 1.3 ? 1.3 : v < -1.3 ? -1.3 : v; } return f; }
function fbm(S, fx, fy, oct, gain, seed, ridge) { const o = new Float32Array(S * S); let a = 1; for (let i = 0; i < oct; i++) { if (fx > S / 3 || fy > S / 3) break; addPerlin(o, S, fx, fy, a, seed + i * 17, ridge); a *= gain; fx *= 2; fy *= 2; } return normalise(o); }

/** Shared base fields, generated once per size; per-use copies are shifted / flipped so they decorrelate. */
const baseCache = new Map();
const BASES = {
  big: (S) => fbm(S, 3, 3, 6, 0.5, 11), mid: (S) => fbm(S, 9, 9, 5, 0.55, 23), fine: (S) => fbm(S, 36, 36, 4, 0.72, 37),
  ridge: (S) => fbm(S, 4, 4, 5, 0.5, 51, true), soft: (S) => fbm(S, 2, 2, 3, 0.45, 71),
  streak: (S) => fbm(S, 40, 2, 3, 0.65, 91), // elongated along v
  white: (S) => { const r = rng(5), o = new Float32Array(S * S); for (let i = 0; i < o.length; i++) o[i] = r() * 2 - 1; return o; },
};
function field(S, kind, k = 0) {
  const key = kind + S; let b = baseCache.get(key); if (!b) baseCache.set(key, b = BASES[kind](S));
  if (!k) return b;
  const o = new Float32Array(S * S), dx = Math.floor(hash(k, 3, 9) * S), dy = Math.floor(hash(k, 7, 5) * S), flip = k & 1;
  for (let y = 0; y < S; y++) { const s = ((flip ? S - 1 - y : y) + dy & (S - 1)) * S, d = y * S; o.set(b.subarray(s + dx, s + S), d); o.set(b.subarray(s, s + dx), d + S - dx); }
  return o;
}
function sample(f, S, u, v) { // wrapped bilinear; u,v in pixels
  const x = Math.floor(u), y = Math.floor(v), a = u - x, b = v - y, M = S - 1, x0 = x & M, x1 = (x + 1) & M, r0 = (y & M) * S, r1 = ((y + 1) & M) * S;
  const p = f[r0 + x0] + (f[r0 + x1] - f[r0 + x0]) * a, q = f[r1 + x0] + (f[r1 + x1] - f[r1 + x0]) * a; return p + (q - p) * b;
}
function warp(f, S, dx, dy, amt) { const o = new Float32Array(S * S), k = amt * S; for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i++) o[i] = sample(f, S, x + dx[i] * k, y + dy[i] * k); return o; }
function blur(f, S, r) { // 2x separable wrapped box
  r = Math.max(1, Math.round(r)); let a = f, M = S - 1; const w = 1 / (2 * r + 1);
  for (let pass = 0; pass < 2; pass++) {
    const t = new Float32Array(S * S), o = new Float32Array(S * S);
    for (let y = 0; y < S; y++) { const R = y * S; let s = 0; for (let k = -r; k <= r; k++) s += a[R + (k & M)]; for (let x = 0; x < S; x++) { t[R + x] = s * w; s += a[R + ((x + r + 1) & M)] - a[R + ((x - r) & M)]; } }
    const acc = new Float32Array(S); for (let k = -r; k <= r; k++) { const R = (k & M) * S; for (let x = 0; x < S; x++) acc[x] += t[R + x]; }
    for (let y = 0; y < S; y++) { const R = y * S, A = ((y + r + 1) & M) * S, B = ((y - r) & M) * S; for (let x = 0; x < S; x++) { o[R + x] = acc[x] * w; acc[x] += t[A + x] - t[B + x]; } }
    a = o;
  }
  return a;
}
/** periodic voronoi, optionally domain warped. e = distance to nearest border (cell units), f1, id 0..1, plus offset to centre */
function voronoi(S, nx, ny, seed, jit = 0.9, wx, wy, amt = 0) {
  const px = new Float32Array(nx * ny), py = new Float32Array(nx * ny), pid = new Float32Array(nx * ny);
  for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) { px[k] = 0.5 + (hash(i, j, seed) - 0.5) * jit; py[k] = 0.5 + (hash(i, j, seed + 1) - 0.5) * jit; pid[k] = hash(i, j, seed + 2); }
  const N = S * S, f1 = new Float32Array(N), e = new Float32Array(N), id = new Float32Array(N), ox = new Float32Array(N), oy = new Float32Array(N), QX = new Float64Array(9), QY = new Float64Array(9), QI = new Int32Array(9); let lcx = 1e9, lcy = 1e9;
  for (let y = 0, o = 0; y < S; y++) for (let x = 0; x < S; x++, o++) {
    let u = x / S, v = y / S; if (wx) { u += wx[o] * amt; v += wy[o] * amt; } u *= nx; v *= ny;
    const cx = Math.floor(u), cy = Math.floor(v), fx = u - cx, fy = v - cy; let d1 = 99, d2 = 99, ax = 0, ay = 0, bx = 0, by = 0, bi = 0;
    if (cx !== lcx || cy !== lcy) { lcx = cx; lcy = cy; for (let j = -1, q = 0; j < 2; j++) { const r = (((cy + j) % ny) + ny) % ny * nx; for (let i = -1; i < 2; i++, q++) { const k = r + (((cx + i) % nx) + nx) % nx; QX[q] = i + px[k]; QY[q] = j + py[k]; QI[q] = k; } } }
    for (let q = 0; q < 9; q++) { const qx = QX[q] - fx, qy = QY[q] - fy, d = qx * qx + qy * qy; if (d < d1) { d2 = d1; bx = ax; by = ay; d1 = d; ax = qx; ay = qy; bi = QI[q]; } else if (d < d2) { d2 = d; bx = qx; by = qy; } }
    const lx = bx - ax, ly = by - ay, l = Math.sqrt(lx * lx + ly * ly) + 1e-6; e[o] = ((ax + bx) * lx + (ay + by) * ly) * 0.5 / l; f1[o] = Math.sqrt(d1); id[o] = pid[bi]; ox[o] = ax; oy[o] = ay;
  }
  return { f1, e, id, ox, oy };
}
/** running-bond ashlar layout. d = rounded distance to joint in row heights, id = per-stone random */
function bricks(S, rows, perRow, seed, wx, wy, amt, vary = 0.3, corner = 0.12) {
  const edges = [], ids = [], lut = [], L = 1024;
  for (let r = 0; r < rows; r++) {
    const off = ((r & 1) * 0.5 + (hash(r, 0, seed) - 0.5) * 0.35) / perRow, e = []; for (let c = 0; c <= perRow; c++) e.push(off + (c + (c % perRow ? 0 : 0) + (hash(c % perRow, r, seed + 4) - 0.5) * vary) / perRow);
    edges.push(e); ids.push(e.map((_, c) => hash(c % perRow, r, seed + 8)));
    const t = new Uint8Array(L + 1); for (let i = 0; i <= L; i++) { const u = e[0] + i / L; let c = 0; while (c < perRow - 1 && e[c + 1] <= u) c++; t[i] = c; } lut.push(t);
  }
  const N = S * S, d = new Float32Array(N), id = new Float32Array(N), lx = new Float32Array(N), ly = new Float32Array(N);
  for (let y = 0, o = 0; y < S; y++) for (let x = 0; x < S; x++, o++) {
    const v = ((y / S + wy[o] * amt) * rows + rows) % rows, r = Math.min(rows - 1, Math.floor(v)), fy = v - r, e = edges[r];
    let u = x / S + wx[o] * amt - e[0]; u -= Math.floor(u); let c = lut[r][Math.floor(u * L)]; u += e[0]; if (u >= e[c + 1] && c < perRow - 1) c++; else if (u < e[c] && c > 0) c--;
    const w = e[c + 1] - e[c], dx = Math.min(u - e[c], e[c + 1] - u) * rows, dy = Math.min(fy, 1 - fy); let q = Math.min(dx, dy);
    if (dx < corner && dy < corner) q = Math.max(0, corner - Math.hypot(corner - dx, corner - dy));
    d[o] = q; id[o] = ids[r][c]; lx[o] = (u - e[c]) / w - 0.5; ly[o] = fy - 0.5;
  }
  return { d, id, lx, ly };
}
/** z-buffered stroke / leaf rasteriser on a torus */
class Strokes {
  constructor(S, wrap = true) { this.S = S; this.wrap = wrap; const n = S * S; this.z = new Float32Array(n).fill(-1); this.id = new Float32Array(n); this.t = new Float32Array(n); this.s = new Float32Array(n); }
  /** x,y,len,w in tile units. bend = sideways curvature. prof(t) = width profile 0..1 */
  add(x, y, ang, len, w, bend, z0, z1, id, prof, curl = 0.5) {
    const S = this.S, M = S - 1, n = Math.ceil(len * S * 1.25), W = w * S * 0.5; let px = x * S, py = y * S; const st = len * S / n;
    for (let i = 0; i <= n; i++) {
      const t = i / n, a = ang + bend * t, c = Math.cos(a), s = Math.sin(a), hw = W * prof(t), m = Math.max(1, Math.ceil(hw * 2.6)); px += c * st; py += s * st; if (hw < 0.2) continue;
      const zb = z0 + (z1 - z0) * t;
      for (let j = 0; j <= m; j++) {
        const q = m === 1 ? j - 0.5 : j / m * 2 - 1; let X = Math.round(px - s * hw * q), Y = Math.round(py + c * hw * q);
        if (this.wrap) { X &= M; Y &= M; } else if (X < 0 || Y < 0 || X > M || Y > M) continue;
        const o = Y * S + X, z = zb + (1 - q * q) * curl * 0.06; if (z > this.z[o]) { this.z[o] = z; this.id[o] = id; this.t[o] = t; this.s[o] = q; }
      }
    }
  }
}
const bladeProf = (t) => Math.pow(1 - t, 0.6) * (0.6 + 0.4 * Math.min(1, t * 5));
const leafProf = (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.75)), 0.8) * (t < 0.06 ? 0.3 : 1);

/* ------------------------------------------------------------------ *
 *  Set assembly: height -> normal, AO, cavity; colour callback
 * ------------------------------------------------------------------ */
const ANISO = 8;
function dataTex(data, S, srgb, clampEdges, mips) {
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = clampEdges ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = ANISO;
  if (mips) { t.mipmaps = mips; t.generateMipmaps = false; } else t.generateMipmaps = true;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.needsUpdate = true; return t;
}
function coverageMips(data, S, ref) { // alpha-tested foliage keeps its coverage in the distance
  const cov = (d) => { let c = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > ref) c++; return c / (d.length / 4); };
  const target = cov(data), out = [{ data, width: S, height: S }]; let src = data, s = S;
  while (s > 1) {
    const n = s >> 1, d = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let c = 0; c < 4; c++) { const a = (y * 2 * s + x * 2) * 4 + c; d[(y * n + x) * 4 + c] = (src[a] + src[a + 4] + src[a + s * 4] + src[a + s * 4 + 4] + 2) >> 2; }
    const o = d.slice(); let lo = 0.5, hi = 6; for (let k = 0; k < 9; k++) { const m = (lo + hi) / 2; let c = 0; for (let i = 3; i < d.length; i += 4) if (d[i] * m > ref) c++; if (c / (n * n) < target) lo = m; else hi = m; }
    for (let i = 3; i < o.length; i += 4) o[i] = Math.min(255, d[i] * hi);
    out.push({ data: o, width: n, height: n }); src = d; s = n;
  }
  return out;
}
/**
 * o: {h, depth (relief as fraction of tile), col(i,out,cav,edge), rough(i,cav,edge), metal?(i), emi?(i,out), alpha?(i), ao}
 * cav 0..1 in recesses, edge 0..1 on exposed ridges
 */
function build(S, o) {
  const N = S * S, M = S - 1, h = o.h, near = blur(h, S, S / 110), far = blur(h, S, S / 26);
  const map = new Uint8Array(N * 4), nrm = new Uint8Array(N * 4), orm = new Uint8Array(N * 4), emi = o.emi ? new Uint8Array(N * 4) : null, hb = new Uint8Array(N);
  const c = [0, 0, 0], k = o.depth * S * 0.5, aoK = (o.ao ?? 1) * o.depth * 26, cK = o.cav ?? 5; let mr = 0, mg = 0, mb = 0, lo = 9, hi = -9;
  for (let i = 0; i < N; i++) { if (h[i] < lo) lo = h[i]; if (h[i] > hi) hi = h[i]; } const hs = 255 / (hi - lo + 1e-6);
  for (let y = 0, i = 0; y < S; y++) {
    const up = ((y + 1) & M) * S, dn = ((y - 1) & M) * S, R = y * S;
    for (let x = 0; x < S; x++, i++) {
      const gx = (h[R + ((x + 1) & M)] - h[R + ((x - 1) & M)]) * k, gy = (h[up + x] - h[dn + x]) * k, l = 127.5 / Math.sqrt(gx * gx + gy * gy + 1), p = i * 4;
      nrm[p] = 127.5 - gx * l + 0.5; nrm[p + 1] = 127.5 - gy * l + 0.5; nrm[p + 2] = 127.5 + l + 0.5; nrm[p + 3] = 255;
      const dn1 = near[i] - h[i], df = far[i] - h[i], cv = clamp(dn1 * cK + df * cK * 0.45), ed = clamp(-dn1 * cK);
      let ao = 1 - clamp(dn1 * 1.1 + df * 0.9, 0, 1) * aoK; ao = ao < 0.18 ? 0.18 : ao;
      o.col(i, c, cv, ed); const r = clamp(c[0], 3, 250), g = clamp(c[1], 3, 250), b = clamp(c[2], 3, 250); map[p] = r; map[p + 1] = g; map[p + 2] = b; map[p + 3] = o.alpha ? o.alpha(i) * 255 : 255; mr += r; mg += g; mb += b;
      orm[p] = ao * 255; orm[p + 1] = clamp(o.rough(i, cv, ed), 0.03, 1) * 255; orm[p + 2] = o.metal ? clamp(o.metal(i, cv, ed)) * 255 : 255; orm[p + 3] = 255; hb[i] = (h[i] - lo) * hs;
      if (emi) { o.emi(i, c); emi[p] = clamp(c[0], 0, 255); emi[p + 1] = clamp(c[1], 0, 255); emi[p + 2] = clamp(c[2], 0, 255); emi[p + 3] = 255; }
    }
  }
  const cut = !!o.alpha; if (cut) { for (let i = 0; i < S; i++) for (const j of [i * S, i * S + S - 1, (S - 1) * S + i]) map[j * 4 + 3] = 0; bleed(map, S); }
  const set = { map: dataTex(map, S, true, cut, cut ? coverageMips(map, S, 100) : null), normalMap: dataTex(nrm, S, false, cut), roughnessMap: dataTex(orm, S, false, cut), size: S, mean: [mr / N / 255, mg / N / 255, mb / N / 255], cutout: cut, metalness: o.metal ? 1 : 0, height: hb };
  set.aoMap = set.roughnessMap; if (o.metal) set.metalnessMap = set.roughnessMap; if (emi) set.emissiveMap = dataTex(emi, S, true);
  return set;
}
function bleed(d, S) { let r = 0, g = 0, b = 0, n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; } r /= n; g /= n; b /= n; for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 20) { d[i] = r; d[i + 1] = g; d[i + 2] = b; } }
/** albedo+height and normal.xy+rough+ao packs: two samplers per layer in the world-space shaders */
function pack(set) {
  if (set.pack) return set.pack; const S = set.size, m = set.map.image.data, n = set.normalMap.image.data, r = set.roughnessMap.image.data, A = new Uint8Array(m), B = new Uint8Array(S * S * 4);
  for (let i = 0, p = 0; i < S * S; i++, p += 4) { A[p + 3] = set.height[i]; B[p] = n[p]; B[p + 1] = n[p + 1]; B[p + 2] = r[p + 1]; B[p + 3] = r[p]; }
  return set.pack = { a: dataTex(A, S, true), n: dataTex(B, S, false), e: set.emissiveMap || null };
}
const mix3 = (c, r, g, b, t) => { c[0] += (r - c[0]) * t; c[1] += (g - c[1]) * t; c[2] += (b - c[2]) * t; };
const set3 = (c, r, g, b) => { c[0] = r; c[1] = g; c[2] = b; };
const mul3 = (c, k) => { c[0] *= k; c[1] *= k; c[2] *= k; };
const F32 = (S, fn) => { const o = new Float32Array(S * S); for (let i = 0; i < o.length; i++) o[i] = fn(i); return o; };

/* ------------------------------------------------------------------ *
 *  Height recipes shared by several sets
 * ------------------------------------------------------------------ */
function rockHeight(S, k = 0, n = 4) {
  const wx = field(S, 'mid', 3 + k), wy = field(S, 'mid', 8 + k), a = voronoi(S, n, n + 1, 100 + k, 1, wx, wy, 0.035), b = voronoi(S, n * 3, n * 3 - 1, 140 + k, 1, wx, wy, 0.02), big = field(S, 'big', 5 + k), fine = field(S, 'fine', 2 + k), ridge = field(S, 'ridge', 6 + k);
  const crack = new Float32Array(S * S);
  const h = F32(S, (i) => {
    const t = a.id[i], t2 = b.id[i], a1 = t * 40, a2 = t2 * 40; // every fragment is a tilted fracture plane
    const plane = (a.ox[i] * Math.cos(a1) + a.oy[i] * Math.sin(a1)) * 0.34 + (t - 0.5) * 0.3, p2 = (b.ox[i] * Math.cos(a2) + b.oy[i] * Math.sin(a2)) * 0.11 + (t2 - 0.5) * 0.07;
    const c = (1 - ss(0, 0.045, a.e[i])) * ss(-0.35, 0.35, wx[i]) * 0.8 + (1 - ss(0, 0.06, b.e[i])) * ss(0.25, 0.8, wy[i]) * 0.45; crack[i] = c;
    return 0.5 + plane + p2 + big[i] * 0.2 + ridge[i] * 0.05 + wx[i] * 0.05 + fine[i] * 0.028 - c * 0.15;
  });
  return { h, crack, id: a.id, id2: b.id, big, mid: wx, fine };
}
function brickHeight(S, rows, per, seed, o = {}) {
  const wx = field(S, 'mid', seed + 1), wy = field(S, 'mid', seed + 4), fine = field(S, 'fine', seed + 2), big = field(S, 'big', seed + 3), mid2 = field(S, 'mid', seed + 7), b = bricks(S, rows, per, seed, wx, wy, 0.0035 * (o.rough ?? 1), o.vary ?? 0.45, 0.16);
  const joint = o.joint ?? 0.022, bev = o.bevel ?? 0.075, face = new Float32Array(S * S);
  const h = F32(S, (i) => {
    const id = b.id[i], chip = ss(0.45, 1.1, mid2[i]) * 0.13 + ss(0.2, 0.9, wx[i]) * 0.05, d = b.d[i] - chip * (1 - ss(0.1, 0.34, b.d[i])) + fine[i] * 0.012, f = ss(joint, joint + bev, d); face[i] = ss(joint * 0.9, joint + 0.05, d);
    const a = id * 50, tilt = (b.lx[i] * Math.cos(a) + b.ly[i] * Math.sin(a)) * 0.13, stone = 0.72 + (id - 0.5) * 0.2 + tilt + big[i] * 0.05 + mid2[i] * 0.06 * (o.pit ?? 1) + fine[i] * 0.03 - ss(0.55, 1, wy[i]) * 0.07;
    return lerp(0.3 + wx[i] * 0.05 + fine[i] * 0.035, stone, f);
  });
  return { h, b, face, wx, wy, fine, big, mid2 };
}

/* ------------------------------------------------------------------ *
 *  Named sets
 * ------------------------------------------------------------------ */
function rockSet(S, k, base, o = {}) {
  const R = rockHeight(S, k, o.n), w = field(S, 'white'), st = field(S, 'soft', 4 + k), m2 = field(S, 'mid', 15 + k);
  return { R, spec: { h: R.h, depth: o.depth ?? 0.1, ao: 0.9, cav: 4,
    col: (i, c, cv, ed) => {
      set3(c, base[0], base[1], base[2]); mul3(c, 1 + (R.id[i] - 0.5) * 0.16 + (R.id2[i] - 0.5) * 0.08 + R.big[i] * 0.12 + R.fine[i] * 0.1 + w[i] * 0.045);
      const warm = ss(-0.1, 1, st[i] + R.mid[i] * 0.35); mix3(c, base[0] * 1.08, base[1] * 0.93, base[2] * 0.76, warm * 0.55 * (o.warm ?? 1));
      const li = ss(0.5, 0.72, m2[i] + R.fine[i] * 0.3) * (o.lichen ?? 0.35); mix3(c, 142, 143, 126, li * 0.7);
      mix3(c, base[0] * 0.36, base[1] * 0.33, base[2] * 0.29, clamp(cv * 0.8 + R.crack[i] * 0.6)); mul3(c, 1 + ed * 0.28);
    },
    rough: (i, cv, ed) => (o.rough ?? 0.84) + R.fine[i] * 0.07 + cv * 0.1 - ed * 0.12 + R.big[i] * 0.04 } };
}
function mossOver(S, spec, amt, o = {}) { // moss cushions gathering in recesses and patches
  const p = field(S, 'big', 21), f = field(S, 'fine', 22), m = field(S, 'mid', 23), w = field(S, 'white', 24), h0 = spec.h, hb = blur(h0, S, S / 60), mask = new Float32Array(S * S);
  const h = F32(S, (i) => { const t = p[i] * 0.55 + m[i] * 0.22 + (hb[i] - h0[i]) * 2.2 + (0.62 - hb[i]) * 0.9 + f[i] * 0.1, k = mask[i] = ss(0.5 - amt, 0.72 - amt, t); return lerp(h0[i], hb[i] + 0.05 + f[i] * 0.05 + m[i] * 0.045, k * 0.85); });
  const c0 = spec.col, r0 = spec.rough, A = o.a ?? [62, 74, 30], B = o.b ?? [104, 108, 48];
  return { ...spec, h, col: (i, c, cv, ed) => { c0(i, c, cv, ed); const k = mask[i], t = clamp(0.45 + m[i] * 0.4 + f[i] * 0.3); const s = (1 - cv * 0.55) * (1 + w[i] * 0.1); mix3(c, lerp(A[0], B[0], t) * s, lerp(A[1], B[1], t) * s, lerp(A[2], B[2], t) * s, k); }, rough: (i, cv, ed) => lerp(r0(i, cv, ed), 0.95, mask[i]) };
}
function frostOver(S, spec, amt, o = {}) { // wind-packed snow in recesses / patches
  const p = field(S, 'big', 31), f = field(S, 'fine', 32), m = field(S, 'mid', 33), w = field(S, 'white', 34), h0 = spec.h, hb = blur(h0, S, S / 40), mask = new Float32Array(S * S);
  const h = F32(S, (i) => { const t = p[i] * 0.55 + m[i] * 0.18 + (hb[i] - h0[i]) * 2.4 + f[i] * 0.08, k = mask[i] = ss(0.36 - amt, 0.74 - amt, t); return lerp(h0[i], hb[i] + 0.05 + m[i] * 0.015 + f[i] * 0.007, k); });
  const c0 = spec.col, r0 = spec.rough;
  return { ...spec, h, col: (i, c, cv, ed) => { c0(i, c, cv, ed); mix3(c, 196, 208, 220, clamp(0.12 + ss(0.2, 0.9, m[i] + f[i] * 0.4) * 0.3 + ed * 0.35) * (o.rime ?? 0.8)); const s = 1 - cv * 0.12 + w[i] * 0.012; mix3(c, 214 * s, 221 * s, 230 * s, mask[i]); }, rough: (i, cv, ed) => lerp(r0(i, cv, ed), 0.72 + f[i] * 0.1, mask[i]) };
}
function brickSet(S, H, base, o = {}) {
  const w = field(S, 'white', 6), st = field(S, 'streak', 3), so = field(S, 'soft', 9), mort = o.mortar ?? [96, 90, 80];
  return { h: H.h, depth: o.depth ?? 0.06, ao: 1.3, cav: 3.6,
    col: (i, c, cv, ed) => {
      const id = H.b.id[i], id2 = (id * 7.31) % 1; set3(c, base[0], base[1], base[2]); mul3(c, 1 + (id - 0.5) * (o.vary ?? 0.34) + H.big[i] * 0.1 + H.mid2[i] * 0.08 + H.fine[i] * 0.09 + w[i] * 0.05); c[0] *= 1 + (id2 - 0.5) * 0.07; c[2] *= 1 - (id2 - 0.5) * 0.08;
      const mv = 1 + H.fine[i] * 0.16 + w[i] * 0.08; mix3(c, mort[0] * mv, mort[1] * mv, mort[2] * mv, 1 - H.face[i]);
      mix3(c, base[0] * 0.34, base[1] * 0.32, base[2] * 0.29, clamp(cv * 0.75 + ss(0.1, 1.1, so[i] + st[i] * 0.35) * (o.grime ?? 0.35))); mul3(c, 1 + ed * 0.3);
    },
    rough: (i, cv, ed) => (o.roughness ?? 0.8) + H.fine[i] * 0.07 + (H.b.id[i] - 0.5) * 0.14 + (1 - H.face[i]) * 0.14 - ed * 0.12 };
}
function metalSpec(S, base, o) {
  const big = field(S, 'big', 41), mid = field(S, 'mid', 42), fine = field(S, 'fine', 43), w = field(S, 'white', 44), sc = new Strokes(S), r = rng(o.seed ?? 77);
  for (let i = 0; i < (o.scratches ?? 420); i++) sc.add(r(), r(), 0.6 + (r() - 0.5) * (i % 4 ? 1.1 : 6.28), 0.012 + r() * r() * 0.13, 0.0021, (r() - 0.5) * 0.3, 0.1, 0.1, 0.15 + 0.85 * r() ** 3, () => 1, 0);
  const V = voronoi(S, o.dents ?? 9, o.dents ?? 9, 60, 1), rustM = F32(S, (i) => ss(0.62 - o.rust, 0.95 - o.rust, big[i] * 0.7 + mid[i] * 0.35 + fine[i] * 0.15));
  const h = F32(S, (i) => 0.5 + (o.hammer ?? 0) * V.f1[i] * V.f1[i] + big[i] * 0.05 + mid[i] * 0.03 - ss(0.75, 1.1, mid[i]) * 0.1 - (sc.z[i] >= 0 ? 0.013 * sc.id[i] : 0) + fine[i] * 0.005 + rustM[i] * (0.03 + fine[i] * 0.05));
  const R = o.rustCol ?? [92, 52, 30];
  return { h, depth: o.depth ?? 0.03, ao: 1.4, cav: 6, col: (i, c, cv, ed) => { set3(c, base[0], base[1], base[2]); mul3(c, 1 + big[i] * 0.07 + fine[i] * 0.05 + w[i] * 0.02); if (sc.z[i] >= 0) mul3(c, 1 + 0.12 * sc.id[i]); mul3(c, (1 - cv * 0.5) * (1 + ed * 0.12)); const v = 1 + fine[i] * 0.25 + mid[i] * 0.15; mix3(c, R[0] * v, R[1] * v, R[2] * v, rustM[i]); },
    rough: (i, cv) => lerp(o.roughness + big[i] * 0.09 + mid[i] * 0.06 + fine[i] * 0.05 + cv * 0.25 + (sc.z[i] >= 0 ? 0.1 : 0), 0.88, rustM[i]), metal: (i) => 1 - rustM[i] * 0.92 };
}

const GEN = {
  rock: (S) => rockSet(S, 0, [122, 117, 109]).spec,
  mossrock: (S) => mossOver(S, rockSet(S, 2, [108, 105, 96], { lichen: 0.6 }).spec, 0.2),
  snowrock: (S) => frostOver(S, rockSet(S, 4, [100, 104, 111], { warm: 0.25, lichen: 0.1 }).spec, 0.12),
  cliff(S) {
    const wx = field(S, 'big', 7), mid = field(S, 'mid', 9), fine = field(S, 'fine', 4), w = field(S, 'white', 2), st = field(S, 'streak', 5), r = rng(9), N = 8, ed = [0]; for (let i = 0; i < N; i++) ed.push(ed[i] + 0.25 + r() * r() * 2.6); const T = ed[N]; for (let i = 0; i <= N; i++) ed[i] /= T;
    const out = ed.map(() => r()), tint = ed.map(() => r()), V = voronoi(S, 7, 9, 210, 1, mid, wx, 0.03), lay = new Uint8Array(S * S), crack = new Float32Array(S * S), fr = new Float32Array(S * S);
    const h = new Float32Array(S * S);
    for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i++) {
      let v = y / S + wx[i] * 0.045 + mid[i] * 0.011; v -= Math.floor(v); let l = 0; while (l < N - 1 && ed[l + 1] <= v) l++; const th = ed[l + 1] - ed[l], t = (v - ed[l]) / th, d = Math.min(t, 1 - t) * th; lay[i] = l; fr[i] = t;
      const joint = V.e[i], cr = (1 - ss(0.0, 0.05, joint)) * ss(-0.5, 0.3, mid[i]), a = V.id[i] * 30; bed = ss(-0.75, 0.55, mid[i] * 0.6 + wx[i] * 0.5 + tint[l] - 0.5) * 0.85; crack[i] = Math.max(cr * 0.7, (1 - ss(0, 0.005, d)) * bed);
      const lam = Math.sin((v * 150 + mid[i] * 1.2 + tint[l] * 9)) * 0.5 + 0.5; // fine sediment laminae
      h[i] = 0.42 + out[l] * 0.26 * ss(0, 0.014, d) + (V.id[i] - 0.5) * 0.3 + (V.ox[i] * Math.cos(a) + V.oy[i] * Math.sin(a)) * 0.16 + t * -0.07 + wx[i] * 0.1 + mid[i] * 0.05 + fine[i] * 0.024 + lam * 0.028 * tint[l] - cr * 0.1 - (1 - ss(0, 0.006, d)) * 0.09 * bed;
    }
    return { h, depth: 0.11, ao: 0.85, cav: 4, col: (i, c, cv, e) => { const t = tint[lay[i]]; set3(c, lerp(98, 120, t), lerp(93, 110, t), lerp(86, 95, t)); mul3(c, 1 + (V.id[i] - 0.5) * 0.14 + wx[i] * 0.09 + fine[i] * 0.09 + w[i] * 0.045); mix3(c, 122, 92, 64, ss(0.2, 1, mid[i] + st[i] * 0.5) * 0.28); mix3(c, 62, 60, 56, ss(0.15, 1.1, st[i] + wx[i] * 0.4) * 0.42); mix3(c, 42, 38, 33, clamp(cv * 0.75 + crack[i] * 0.5)); mul3(c, 1 + e * 0.28); }, rough: (i, cv, e) => 0.86 + fine[i] * 0.07 + cv * 0.08 - e * 0.1 };
  },
  grass(S) {
    const sk = new Strokes(S), r = rng(3), big = field(S, 'big', 3), mid = field(S, 'mid', 5), fine = field(S, 'fine', 5), n = 9500;
    for (let i = 0; i < n; i++) { const x = r(), y = r(), o = (Math.floor(y * S) * S + Math.floor(x * S)), z = i / n * 0.65, flow = big[o] * 2.6 + r() * 3.6; sk.add(x, y, flow, 0.03 + r() * 0.055, 0.0042 + r() * 0.0042, (r() - 0.5) * 1.8, z * 0.7, z + 0.2 + r() * 0.12, r(), bladeProf); }
    const h = F32(S, (i) => (sk.z[i] < 0 ? 0 : sk.z[i]) + big[i] * 0.1 + mid[i] * 0.06);
    return { h, depth: 0.04, ao: 1.2, cav: 2.4, col: (i, c, cv) => { const d = sk.id[i], t = sk.t[i], z = clamp(sk.z[i] * 1.25); set3(c, 60 + d * 26, 76 + d * 22, 30 + d * 10); const dry = d > 0.86 ? 0.85 : ss(0.1, 1.1, big[i] + mid[i] * 0.4) * 0.35; mix3(c, 132, 118, 70, dry); mul3(c, (0.5 + 0.6 * z) * (0.84 + 0.3 * t) * (1 + mid[i] * 0.1 + fine[i] * 0.05) * (1 - 0.13 * Math.abs(sk.s[i]))); if (sk.z[i] < 0) set3(c, 44, 37, 25); mul3(c, 1 - cv * 0.5); }, rough: (i, cv) => 0.78 + cv * 0.18 - sk.t[i] * 0.08 };
  },
  dirt(S) {
    const big = field(S, 'big', 13), mid = field(S, 'mid', 14), fine = field(S, 'fine', 15), w = field(S, 'white', 3), P = voronoi(S, 26, 26, 300, 1, mid, big, 0.008), Q = voronoi(S, 10, 10, 330, 1, mid, big, 0.02), peb = new Float32Array(S * S);
    const h = F32(S, (i) => { const rad = P.id[i] > 0.62 ? 0.16 + (P.id[i] - 0.62) * 0.65 : 0, q = Q.id[i] > 0.78 ? 0.2 + (Q.id[i] - 0.78) * 0.7 : 0; let a = rad ? Math.sqrt(Math.max(0, 1 - (P.f1[i] / rad) ** 2)) * rad * 0.65 : 0, b = q ? Math.sqrt(Math.max(0, 1 - (Q.f1[i] / q) ** 2)) * q * 1.3 : 0; peb[i] = b > a ? (b > 0.02 ? 2 + Q.id[i] : 0) : a > 0.01 ? 1 + P.id[i] : 0; return 0.35 + big[i] * 0.13 + mid[i] * 0.08 + fine[i] * 0.055 + Math.max(a, b); });
    return { h, depth: 0.045, ao: 1.4, cav: 3.4, col: (i, c, cv, e) => { set3(c, 98, 78, 57); mul3(c, 1 + big[i] * 0.16 + mid[i] * 0.1 + fine[i] * 0.17 + w[i] * 0.07); mix3(c, 122, 103, 78, ss(0.2, 1, mid[i] - big[i] * 0.3) * 0.4); if (peb[i]) { const t = (peb[i] * 13.7) % 1; mix3(c, 98 + t * 46, 92 + t * 40, 82 + t * 34, 0.8); mul3(c, 1 + fine[i] * 0.08); } mul3(c, (1 - cv * 0.6) * (1 + e * 0.15)); }, rough: (i, cv) => (peb[i] ? 0.76 : 0.93) + fine[i] * 0.05 + cv * 0.05 };
  },
  forestfloor(S) {
    const r = rng(14), sk = new Strokes(S), big = field(S, 'big', 17), mid = field(S, 'mid', 18), fine = field(S, 'fine', 19), w = field(S, 'white', 7);
    for (let i = 0; i < 1500; i++) sk.add(r(), r(), r() * 6.28, 0.04 + r() * 0.05, 0.0035, (r() - 0.5) * 0.6, r() * 0.35, r() * 0.35, 3 + r(), () => 1, 0.4); // needles
    for (let i = 0; i < 620; i++) { const z = 0.08 + i / 620 * 0.4; sk.add(r(), r(), r() * 6.28, 0.045 + r() * 0.055, 0.026 + r() * 0.028, (r() - 0.5) * 1.1, z, z + (r() - 0.3) * 0.16, r(), leafProf, -0.9 + r() * 2); }
    for (let i = 0; i < 46; i++) { const z = 0.4 + r() * 0.2; sk.add(r(), r(), r() * 6.28, 0.08 + r() * 0.2, 0.006 + r() * 0.009, (r() - 0.5) * 0.7, z, z, 5 + r(), (t) => 1 - t * 0.6, 2.4); }
    const moss = F32(S, (i) => ss(0.5, 0.75, big[i] + mid[i] * 0.3 + fine[i] * 0.15)), h = F32(S, (i) => { const s = sk.z[i], v = s < 0 ? 0 : s, vein = sk.id[i] < 1 && s >= 0 ? (1 - ss(0, 0.16, Math.abs(sk.s[i]))) * 0.02 : 0; return lerp(v + vein, 0.32 + mid[i] * 0.09 + fine[i] * 0.07, moss[i] * (sk.id[i] < 1 && s > 0.38 ? 0 : 0.9)) + big[i] * 0.12 + mid[i] * 0.05 + fine[i] * 0.022; });
    return { h, depth: 0.05, ao: 1.3, cav: 3, col: (i, c, cv, e) => {
      const id = sk.id[i], s = sk.z[i]; if (s < 0) set3(c, 52, 41, 30); else if (id < 1) { const k = (id * 9.7) % 1; set3(c, 84 + k * 50, 58 + k * 34, 34 + k * 16); if (id > 0.9) set3(c, 112, 100, 48); else if (id < 0.3) mul3(c, 0.6); mul3(c, 1 + (1 - ss(0, 0.13, Math.abs(sk.s[i]))) * 0.2 - Math.abs(sk.s[i]) * 0.12); } else if (id < 5) { const k = id - 3; set3(c, 96 + k * 34, 66 + k * 22, 38 + k * 12); } else set3(c, 82, 68, 54);
      mul3(c, 1 + mid[i] * 0.12 + fine[i] * 0.13 + w[i] * 0.04); const m = moss[i] * (id < 1 && s > 0.38 ? 0 : 0.92), t = 1 + fine[i] * 0.3 + mid[i] * 0.2; mix3(c, 68 * t, 76 * t, 32 * t, m); mul3(c, (1 - cv * 0.65) * (1 + e * 0.12)); },
    rough: (i, cv) => (sk.id[i] < 1 && sk.z[i] >= 0 ? 0.7 : 0.9) + fine[i] * 0.07 + cv * 0.1 };
  },
  bark(S) {
    const wx = field(S, 'mid', 25), wy = field(S, 'big', 26), fine = field(S, 'fine', 27), st = field(S, 'streak', 28), w = field(S, 'white', 9), V = voronoi(S, 9, 3, 400, 1, wx, wy, 0.045), U = voronoi(S, 17, 8, 420, 1, wy, wx, 0.03), fur = new Float32Array(S * S);
    const h = F32(S, (i) => { const f = ss(0.02, 0.27, V.e[i]), g = ss(0, 0.13, U.e[i]); fur[i] = 1 - f; return 0.12 + f * (0.42 + V.id[i] * 0.18) + f * (g * 0.13 + (U.id[i] - 0.5) * 0.1) + st[i] * 0.075 + wx[i] * 0.05 + fine[i] * 0.035; });
    return { h, depth: 0.085, ao: 0.9, cav: 3, col: (i, c, cv, e) => { set3(c, 104, 88, 71); mul3(c, 1 + (V.id[i] - 0.5) * 0.2 + (U.id[i] - 0.5) * 0.14 + st[i] * 0.14 + fine[i] * 0.12 + w[i] * 0.05); mix3(c, 116, 112, 102, ss(0.3, 1, wx[i] + st[i] * 0.4) * 0.4); mix3(c, 94, 100, 64, ss(0.35, 0.9, wy[i] + fine[i] * 0.3) * 0.4 * (1 - fur[i])); mix3(c, 36, 27, 20, clamp(fur[i] * 0.75 + cv * 0.5)); mul3(c, 1 + e * 0.25); }, rough: (i, cv) => 0.88 + fine[i] * 0.07 + cv * 0.08 };
  },
  leaf(S) {
    const sk = new Strokes(S, false), r = rng(31), mid = field(S, 'mid', 2), fine = field(S, 'fine', 3);
    const twig = (x, y, a, len, depth) => {
      const b = (r() - 0.5) * 0.5; sk.add(x, y, a, len, depth ? 0.008 : 0.013, b, 0.3, 0.3, 5, (t) => 1 - t * 0.6, 1.5); let px = x, py = y; const n = depth ? 9 : 9;
      for (let i = 0; i <= n; i++) { const t = i / n, q = a + b * t; if (i) { px += Math.cos(q) * len / n; py += Math.sin(q) * len / n; } if (depth) { const sd = i & 1 ? 1 : -1, L = 0.1 + r() * 0.05; sk.add(px, py, i === n ? q : q + sd * (0.65 + r() * 0.55), L, L * 0.5, -sd * r() * 0.6, r() * 0.8, r() * 0.8, r(), leafProf, 1); } else if (i > 1 && i < n) twig(px, py, q + (i & 1 ? 1 : -1) * (0.75 + r() * 0.4), 0.38 * (1 - t * 0.45), 1); else if (i === n) twig(px, py, q, 0.17, 1); }
    };
    twig(0.5, 0.02, 1.57, 0.72, 0);
    const h = F32(S, (i) => { const s = sk.z[i]; if (s < 0) return 0.3; if (sk.id[i] > 1) return 0.4; const q = Math.abs(sk.s[i]), v = Math.abs(((sk.t[i] * 7 - q * 1.6) % 1 + 1) % 1 - 0.5); return 0.4 + s * 0.2 + q * 0.12 - (1 - ss(0, 0.14, q)) * 0.07 - (1 - ss(0, 0.12, v)) * 0.03; });
    return { h, depth: 0.05, ao: 0.4, cav: 2, alpha: (i) => (sk.z[i] < 0 ? 0 : 1), col: (i, c) => { const id = sk.id[i], q = Math.abs(sk.s[i]); if (id > 1) { set3(c, 82, 66, 48); return; } const k = (id * 9.3) % 1; set3(c, 62 + k * 30, 84 + k * 26, 30 + k * 12); if (id > 0.93) set3(c, 128, 112, 48); mul3(c, (0.72 + sk.z[i] * 0.42) * (1 + mid[i] * 0.1 + fine[i] * 0.08)); const v = Math.abs(((sk.t[i] * 7 - q * 1.6) % 1 + 1) % 1 - 0.5); mix3(c, 130, 146, 82, Math.max(1 - ss(0, 0.1, q), (1 - ss(0, 0.1, v)) * 0.4) * 0.4); }, rough: (i) => 0.56 + fine[i] * 0.1 };
  },
  grassblade(S) {
    const sk = new Strokes(S, false), r = rng(41), fine = field(S, 'fine', 6), st = field(S, 'streak', 2);
    for (let i = 0; i < 46; i++) { const x = 0.5 + (r() - 0.5) * 0.6, L = 0.4 + r() * 0.52, z = i / 46 * 0.8; sk.add(x, -0.02, 1.5708 - (x - 0.5) * 0.75 + (r() - 0.5) * 0.25, L, 0.02 + r() * 0.017, (r() - 0.5) * 0.7 + (x - 0.5) * 0.25, z, z + 0.1, r(), (t) => Math.pow(1 - t, 0.75), 0.8); }
    const h = F32(S, (i) => (sk.z[i] < 0 ? 0.2 : 0.3 + sk.z[i] * 0.2 + Math.abs(sk.s[i]) * 0.1));
    return { h, depth: 0.05, ao: 0.3, cav: 2, alpha: (i) => (sk.z[i] < 0 ? 0 : 1), col: (i, c) => { const id = sk.id[i], y = Math.floor(i / S) / S; set3(c, 72 + id * 28, 94 + id * 22, 36 + id * 10); mix3(c, 156, 142, 86, id > 0.84 ? 0.75 : ss(0.55, 1, sk.t[i]) * 0.45); mul3(c, (0.42 + 0.68 * ss(0, 0.5, y)) * (0.86 + sk.z[i] * 0.22) * (1 + st[i] * 0.07 + fine[i] * 0.05) * (1 + (1 - ss(0, 0.22, Math.abs(sk.s[i]))) * 0.14)); }, rough: () => 0.6 };
  },
  stonebrick(S) { return brickSet(S, brickHeight(S, 5, 3, 50), [131, 124, 112]); },
  mossbrick(S) { return mossOver(S, brickSet(S, brickHeight(S, 5, 3, 60, { rough: 1.5 }), [114, 110, 98], { grime: 0.5 }), 0.27); },
  frostbrick(S) { return frostOver(S, brickSet(S, brickHeight(S, 5, 3, 70), [104, 113, 125], { mortar: [104, 112, 122], grime: 0.25 }), 0.04, { rime: 1 }); },
  darkbrick(S) { return brickSet(S, brickHeight(S, 7, 4, 80, { rough: 1.3 }), [70, 61, 57], { mortar: [40, 36, 34], vary: 0.5, grime: 0.55, roughness: 0.74 }); },
  cobble(S) {
    const wx = field(S, 'mid', 51), wy = field(S, 'mid', 52), fine = field(S, 'fine', 53), big = field(S, 'big', 54), w = field(S, 'white', 11), V = voronoi(S, 7, 7, 500, 0.62, wx, wy, 0.009), face = new Float32Array(S * S);
    const h = F32(S, (i) => { const e = Math.min(V.e[i], (0.62 + V.id[i] * 0.1 - V.f1[i]) * 0.9) + fine[i] * 0.008, d = clamp((e - 0.03) / 0.4), f = Math.sqrt(1 - (1 - d) * (1 - d)); face[i] = ss(0.015, 0.06, e); const a = V.id[i] * 40; return lerp(0.24 + wx[i] * 0.045 + fine[i] * 0.045, 0.24 + f * 0.42 + (V.id[i] - 0.5) * 0.14 + (V.ox[i] * Math.cos(a) + V.oy[i] * Math.sin(a)) * 0.1 + wy[i] * 0.045 + fine[i] * 0.02, face[i]); });
    return { h, depth: 0.075, ao: 0.95, cav: 2.6, col: (i, c, cv, e) => { const t = V.id[i], t2 = (t * 9.7) % 1; set3(c, 92 + t * 42 + t2 * 8, 89 + t * 38, 84 + t * 34 - t2 * 8); mul3(c, 1 + wy[i] * 0.1 + fine[i] * 0.12 + big[i] * 0.08 + w[i] * 0.05); const g = 1 + fine[i] * 0.25; mix3(c, 76 * g, 66 * g, 52 * g, 1 - face[i]); mix3(c, 72, 78, 42, (1 - face[i]) * ss(0.1, 0.9, big[i]) * 0.7); mul3(c, (1 - cv * 0.5) * (1 + e * 0.22)); }, rough: (i, cv) => lerp(0.95, 0.66 + V.id[i] * 0.14 + fine[i] * 0.07 + wy[i] * 0.06, face[i]) };
  },
  plaster(S) {
    const big = field(S, 'big', 61), mid = field(S, 'mid', 62), fine = field(S, 'fine', 63), so = field(S, 'soft', 64), st = field(S, 'streak', 65), w = field(S, 'white', 12), V = voronoi(S, 4, 4, 600, 1, mid, big, 0.06), br = brickHeight(S, 9, 5, 66), fall = new Float32Array(S * S), cr = new Float32Array(S * S);
    const h = F32(S, (i) => { const k = fall[i] = ss(0.76, 0.8, big[i] + mid[i] * 0.18 + fine[i] * 0.04), c = cr[i] = (1 - ss(0.003, 0.018, V.e[i])) * ss(-0.1, 0.5, so[i] + mid[i] * 0.4); return lerp(0.78 + big[i] * 0.05 + mid[i] * 0.035 + fine[i] * 0.02 - c * 0.13, br.h[i] * 0.45, k); });
    return { h, depth: 0.03, ao: 1.4, cav: 4.5, col: (i, c, cv, e) => { set3(c, 176, 163, 140); mul3(c, 1 + big[i] * 0.06 + mid[i] * 0.05 + fine[i] * 0.05 + w[i] * 0.025); mix3(c, 122, 104, 80, ss(-0.1, 1.2, so[i] + st[i] * 0.45) * 0.55); mix3(c, 66, 57, 46, cr[i] * 0.65); const t = 1 + (br.b.id[i] - 0.5) * 0.4 + br.fine[i] * 0.15; mix3(c, lerp(112, 116, br.face[i]) * t, lerp(102, 78, br.face[i]) * t, lerp(88, 60, br.face[i]) * t, fall[i]); mul3(c, (1 - cv * 0.55) * (1 + e * 0.12)); }, rough: (i, cv) => 0.87 + fine[i] * 0.06 + cv * 0.06 };
  },
  wood(S) { // planks run along V
    const wx = field(S, 'big', 71), mid = field(S, 'mid', 72), fine = field(S, 'fine', 73), st = field(S, 'streak', 74), w = field(S, 'white', 13), N = 5, h = new Float32Array(S * S), g = new Float32Array(S * S), id = new Float32Array(S * S), gap = new Float32Array(S * S), nail = new Float32Array(S * S);
    const L1 = addPerlin(new Float32Array(S * S), S, 10, 1, 1, 7);
    for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i++) {
      const u = x / S * N, p = Math.floor(u), f = u - p, joint = hash(p, 1, 7); let v = y / S - joint; v -= Math.floor(v); const pid = hash(p, 2, 7); id[i] = pid; const ed = Math.min(f, 1 - f) / N, ev = Math.min(v, 1 - v);
      const kx = f - (0.3 + 0.4 * hash(p, 4, 7)), kv = v - (0.25 + 0.5 * hash(p, 5, 7)), kd = Math.sqrt(kx * kx * 0.9 + kv * kv * N * N * 0.16), knot = Math.exp(-kd * kd * 60) * (pid > 0.35 ? 1 : 0);
      const ring = Math.sin((f * 5 + pid * 20 + L1[i] * 3.4 + mid[i] * 0.12) * 6.28 + knot * 16); g[i] = ring * 0.5 + 0.5;
      const split = ss(0.55, 0.9, st[i] + wx[i] * 0.25), d = Math.min(ed, ev) + mid[i] * 0.0009; gap[i] = 1 - ss(0.002, 0.0065, d);
      const nx = (Math.min(Math.abs(f - 0.2), Math.abs(f - 0.8))) / N, nv = Math.abs(ev - 0.03), nd = Math.hypot(nx, nv); nail[i] = 1 - ss(0.0062, 0.0085, nd);
      h[i] = 0.62 + (pid - 0.5) * 0.16 - Math.pow(Math.abs(f - 0.5) * 2, 6) * 0.1 + st[i] * 0.06 - g[i] * 0.05 - split * 0.14 + knot * 0.06 + fine[i] * 0.016 - gap[i] * 0.55 - (1 - ss(0.008, 0.013, nd)) * 0.07 + nail[i] * 0.05;
    }
    return { h, depth: 0.035, ao: 1.4, cav: 3.4, col: (i, c, cv, e) => { const t = id[i]; set3(c, 122 + t * 18, 94 + t * 14, 66 + t * 14); mul3(c, 1 - g[i] * 0.24 + st[i] * 0.12 + fine[i] * 0.07 + w[i] * 0.03); mix3(c, 122, 116, 106, ss(-0.1, 1.1, wx[i] + st[i] * 0.3) * 0.5); mix3(c, 30, 23, 17, clamp(gap[i] * 0.95 + cv * 0.6)); mul3(c, 1 + e * 0.18); mix3(c, 54, 46, 41, nail[i]); }, rough: (i, cv) => 0.74 + g[i] * 0.1 + fine[i] * 0.06 + cv * 0.12 - nail[i] * 0.2 };
  },
  snow(S) {
    const so = field(S, 'soft', 81), big = field(S, 'big', 82), mid = field(S, 'mid', 83), fine = field(S, 'fine', 84), w = field(S, 'white', 14), rip = warp(fbm(S, 3, 14, 3, 0.5, 88), S, big, so, 0.05);
    const h = F32(S, (i) => 0.5 + so[i] * 0.16 + big[i] * 0.09 + rip[i] * 0.055 + mid[i] * 0.022 + fine[i] * 0.016 - ss(0.8, 1.1, mid[i]) * 0.05 + w[i] * 0.004);
    return { h, depth: 0.055, ao: 0.8, cav: 5, col: (i, c, cv) => { set3(c, 229, 234, 240); mul3(c, 1 + fine[i] * 0.02 + mid[i] * 0.012 + w[i] * 0.012); mix3(c, 176, 194, 218, clamp(cv * 0.5 + ss(0, 1.2, -so[i]) * 0.18)); }, rough: (i) => (w[i] > 0.985 ? 0.18 : 0.72 + fine[i] * 0.12 + mid[i] * 0.05) };
  },
  ice(S) {
    const big = field(S, 'big', 85), mid = field(S, 'mid', 86), fine = field(S, 'fine', 87), so = field(S, 'soft', 88), A = voronoi(S, 3, 3, 700, 1, mid, big, 0.05), B = voronoi(S, 8, 8, 720, 1, big, mid, 0.035), cr = new Float32Array(S * S), veil = new Float32Array(S * S);
    const h = F32(S, (i) => { const a = 1 - ss(0, 0.014, A.e[i]), b = (1 - ss(0, 0.02, B.e[i])) * ss(0, 0.6, so[i] + mid[i] * 0.3); cr[i] = Math.max(a, b * 0.7); veil[i] = Math.max((1 - ss(0, 0.2, A.e[i])) * ss(-0.3, 0.7, mid[i]) * 0.65, (1 - ss(0, 0.2, B.e[i])) * 0.3 * ss(0, 0.6, so[i])); return 0.5 + so[i] * 0.09 + big[i] * 0.07 + (A.id[i] - 0.5) * 0.06 + mid[i] * 0.012 + fine[i] * 0.004 - cr[i] * 0.06; });
    return { h, depth: 0.03, ao: 0.6, cav: 5, col: (i, c) => { set3(c, 98, 142, 168); mul3(c, 1 + big[i] * 0.15 + (B.id[i] - 0.5) * 0.08 + mid[i] * 0.05); mix3(c, 58, 104, 138, ss(0, 1, -so[i] - big[i] * 0.3) * 0.6); mix3(c, 188, 212, 224, clamp(veil[i] + ss(0.35, 1.1, mid[i] + fine[i] * 0.4) * 0.35)); mix3(c, 226, 238, 244, cr[i] * 0.85); }, rough: (i) => 0.1 + clamp(ss(0, 1.1, mid[i] + fine[i] * 0.3)) * 0.28 + cr[i] * 0.35 + veil[i] * 0.2 };
  },
  basalt(S) {
    const { R, spec } = rockSet(S, 9, [52, 50, 51], { warm: 0.35, lichen: 0.04, rough: 0.8 }), P = voronoi(S, 34, 34, 800, 1, R.mid, R.big, 0.01), pit = F32(S, (i) => { const rad = P.id[i] > 0.4 ? 0.1 + (P.id[i] - 0.4) * 0.42 : 0; return rad ? (1 - ss(rad * 0.55, rad, P.f1[i])) * ss(-0.6, 0.4, R.mid[i]) : 0; });
    const h = F32(S, (i) => spec.h[i] - pit[i] * 0.085), c0 = spec.col; return { ...spec, h, col: (i, c, cv, e) => { c0(i, c, cv, e); mul3(c, 1 - pit[i] * 0.45); mix3(c, 96, 58, 42, ss(0.45, 1.1, R.big[i] + R.fine[i] * 0.3) * 0.28); } };
  },
  lavacrust(S) {
    const big = field(S, 'big', 91), mid = field(S, 'mid', 92), fine = field(S, 'fine', 93), rid = field(S, 'ridge', 95), so = field(S, 'soft', 96), w = field(S, 'white', 15), A = voronoi(S, 5, 5, 900, 1, mid, big, 0.05), B = voronoi(S, 13, 13, 920, 1, big, mid, 0.03), heat = new Float32Array(S * S), glow = new Float32Array(S * S);
    const rope = warp(fbm(S, 5, 22, 2, 0.5, 97), S, big, so, 0.12);
    const h = F32(S, (i) => { const wd = 0.05 + ss(-0.6, 1, big[i]) * 0.13, a = 1 - ss(wd * 0.25, wd, A.e[i] + fine[i] * 0.012), b = (1 - ss(0.01, 0.07, B.e[i])) * ss(0.1, 0.8, mid[i] - big[i] * 0.2); heat[i] = clamp(a + b * 0.6); glow[i] = 1 - ss(0, wd * 3.2, A.e[i]); return lerp(0.45 + ss(0, 0.35, A.e[i]) * 0.24 + (A.id[i] - 0.5) * 0.14 + rope[i] * 0.05 + (B.id[i] - 0.5) * 0.06 + mid[i] * 0.05 + fine[i] * 0.03, 0.22 + mid[i] * 0.025, heat[i]); });
    return { h, depth: 0.07, ao: 0.8, cav: 3, col: (i, c, cv, e) => { set3(c, 48, 43, 42); mul3(c, 1 + (A.id[i] - 0.5) * 0.3 + rope[i] * 0.14 + mid[i] * 0.14 + fine[i] * 0.16 + w[i] * 0.06 + e * 0.4 - cv * 0.4); mix3(c, 74, 40, 28, glow[i] * 0.35); mix3(c, 70, 24, 10, heat[i]); }, rough: (i, cv, e) => lerp(0.8 + fine[i] * 0.1 - e * 0.15, 0.55, heat[i]),
      emi: (i, c) => { const t = clamp(heat[i] * (0.8 + mid[i] * 0.3 + rid[i] * 0.2 + fine[i] * 0.1)); const s = ss(0.02, 1, t); set3(c, 255 * Math.pow(s, 0.5) + glow[i] * 26, 205 * Math.pow(s, 1.7) + glow[i] * 3, 95 * Math.pow(s, 4.5)); } };
  },
  obsidian(S) {
    const big = field(S, 'big', 101), mid = field(S, 'mid', 102), fine = field(S, 'fine', 103), so = field(S, 'soft', 104), V = voronoi(S, 5, 5, 1000, 1, big, mid, 0.02), B = voronoi(S, 12, 12, 1020, 1, big, mid, 0.02);
    const h = F32(S, (i) => { const a = V.id[i] * 40, b = B.id[i] * 40, con = Math.sin(V.f1[i] * 46 + V.id[i] * 9) * 0.006 * ss(0.15, 0.6, V.f1[i]); return 0.5 + (V.ox[i] * Math.cos(a) + V.oy[i] * Math.sin(a)) * 0.42 + V.f1[i] * V.f1[i] * 0.2 + con + (B.id[i] > 0.6 ? (B.ox[i] * Math.cos(b) + B.oy[i] * Math.sin(b)) * 0.16 : 0) + big[i] * 0.05 + fine[i] * 0.003; });
    return { h, depth: 0.09, ao: 0.6, cav: 4, col: (i, c, cv, e) => { set3(c, 25, 24, 28); mul3(c, 1 + big[i] * 0.2 + fine[i] * 0.06); mix3(c, 48, 38, 40, ss(0.2, 1, so[i] + big[i] * 0.4) * 0.5); mix3(c, 82, 80, 88, e * 0.55); mul3(c, 1 - cv * 0.3); }, rough: (i, cv, e) => 0.13 + ss(0, 1, mid[i]) * 0.14 + e * 0.25 + cv * 0.22 + fine[i] * 0.02 };
  },
  metal: (S) => metalSpec(S, [172, 172, 170], { rust: -0.28, roughness: 0.36, hammer: 0.05 }),
  darkmetal: (S) => metalSpec(S, [98, 97, 99], { rust: 0.02, roughness: 0.46, hammer: 0.1, seed: 79, rustCol: [80, 50, 34] }),
  gold: (S) => metalSpec(S, [226, 178, 98], { rust: -0.12, roughness: 0.28, hammer: 0.12, dents: 12, seed: 80, rustCol: [92, 66, 34], scratches: 220 }),
  leather(S) {
    const big = field(S, 'big', 111), mid = field(S, 'mid', 112), fine = field(S, 'fine', 113), rid = field(S, 'ridge', 114), V = voronoi(S, 46, 46, 1100, 1, mid, big, 0.012), U = voronoi(S, 15, 15, 1120, 1, big, mid, 0.05);
    const h = F32(S, (i) => 0.5 + ss(0, 0.32, V.e[i]) * 0.13 + ss(0, 0.13, U.e[i]) * 0.07 + V.id[i] * 0.03 + big[i] * 0.09 + mid[i] * 0.05 - ss(0.7, 1.2, rid[i]) * 0.14);
    return { h, depth: 0.018, ao: 2, cav: 5, col: (i, c, cv, e) => { set3(c, 104, 72, 48); mul3(c, 1 + big[i] * 0.16 + mid[i] * 0.09 + fine[i] * 0.05); mix3(c, 142, 108, 78, clamp(ss(0.3, 1.1, mid[i] + big[i] * 0.5) * 0.4 + e * 0.35)); mix3(c, 44, 28, 19, cv * 0.7); }, rough: (i, cv, e) => 0.6 + mid[i] * 0.09 + cv * 0.2 + ss(0.3, 1.1, big[i]) * 0.12 - e * 0.06 };
  },
  cloth(S) { // neutral linen: tint with opts.color
    const big = field(S, 'big', 121), mid = field(S, 'mid', 122), fine = field(S, 'fine', 123), st = field(S, 'streak', 124), w = field(S, 'white', 17), n = 64, h = new Float32Array(S * S), tone = new Float32Array(S * S);
    for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i++) { const u = x / S * n + mid[i] * 0.22, v = y / S * n + fine[i] * 0.12 + big[i] * 0.3, a = Math.floor(u), b = Math.floor(v), fu = u - a - 0.5, fv = v - b - 0.5, over = (a + b) & 1, wa = 1 - fu * fu * 3.6, wb = 1 - fv * fv * 3.6; const p = over ? wa * (0.75 + 0.25 * Math.cos(fv * 3.14)) : wb * (0.75 + 0.25 * Math.cos(fu * 3.14)); tone[i] = hash(over ? ((a % n) + n) % n : 900 + ((b % n) + n) % n, 1, 2); h[i] = 0.4 + p * 0.3 + (tone[i] - 0.5) * 0.12 + mid[i] * 0.09 + big[i] * 0.2; }
    return { h, depth: 0.011, ao: 2.4, cav: 2.6, col: (i, c, cv) => { set3(c, 168, 162, 152); mul3(c, 1 + (tone[i] - 0.5) * 0.16 + big[i] * 0.07 + mid[i] * 0.05 + w[i] * 0.05); mix3(c, 104, 96, 84, ss(0.1, 1.2, big[i] + st[i] * 0.2) * 0.35); mul3(c, 1 - cv * 0.5); }, rough: () => 0.92 };
  },
  fur(S) { // strands lie toward -V
    const sk = new Strokes(S), r = rng(131), big = field(S, 'big', 131), mid = field(S, 'mid', 132), n = 7600;
    for (let i = 0; i < n; i++) { const x = r(), y = r(), o = Math.floor(y * S) * S + Math.floor(x * S), z = i / n * 0.6; sk.add(x, y, -1.5708 + big[o] * 0.55 + mid[o] * 0.35 + (r() - 0.5) * 0.4, 0.06 + r() * 0.08, 0.0034 + r() * 0.0036, (r() - 0.5) * 0.8, z + 0.16, z, r(), bladeProf); }
    const h = F32(S, (i) => Math.max(0, sk.z[i]) + big[i] * 0.12 + mid[i] * 0.07);
    return { h, depth: 0.03, ao: 1.4, cav: 2.6, col: (i, c, cv, e) => { const d = sk.id[i]; set3(c, 104 + d * 34, 88 + d * 28, 70 + d * 22); if (d > 0.9) set3(c, 158, 146, 126); mul3(c, (0.62 + 0.5 * clamp(sk.z[i] * 1.3)) * (0.78 + 0.34 * sk.t[i]) * (1 + mid[i] * 0.12) * (1 - cv * 0.55) * (1 + e * 0.12)); }, rough: (i, cv) => 0.72 + cv * 0.2 };
  },
  scale(S) { // overlapping plates, free edge toward -V
    const n = 10, big = field(S, 'big', 141), mid = field(S, 'mid', 142), fine = field(S, 'fine', 143), h = new Float32Array(S * S), id = new Float32Array(S * S), edge = new Float32Array(S * S), keel = new Float32Array(S * S);
    for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i++) {
      const u = x / S * n + mid[i] * 0.05, v = y / S * n + big[i] * 0.05; let best = -9;
      for (let k = 0; k < 3; k++) { const row = Math.floor(v) + k, off = row & 1 ? 0.5 : 0, col = Math.floor(u - off), fx = u - off - col - 0.5, fy = v - row + 1; // fy 0 at the free tip..2 under neighbours
        const tip = fx * fx * 2.6, d = fy - tip + (k - 0) * 0; const q = v - (row - 1) - tip - 0.02; if (q < 0) continue; const z = 0.75 - q * 0.36 - fx * fx * 0.5 + (0.14 * ss(0, 0.14, q) - 0.14); if (z > best) { best = z; id[i] = hash(((col % n) + n) % n, ((row % n) + n) % n, 140); edge[i] = 1 - ss(0, 0.13, q); keel[i] = 1 - ss(0, 0.07, Math.abs(fx)); } }
      h[i] = best + keel[i] * 0.05 + (id[i] - 0.5) * 0.06 + big[i] * 0.03 + fine[i] * 0.016;
    }
    return { h, depth: 0.06, ao: 1.1, cav: 2.6, col: (i, c, cv, e) => { const t = id[i]; set3(c, 78 + t * 20, 80 + t * 16, 66 + t * 14); mul3(c, 1 + big[i] * 0.16 + mid[i] * 0.09 + fine[i] * 0.09); mix3(c, 148, 136, 108, clamp(edge[i] * 0.45 + keel[i] * 0.12 + e * 0.2)); mix3(c, 26, 23, 20, cv * 0.75); }, rough: (i, cv) => 0.42 + id[i] * 0.12 + fine[i] * 0.08 + mid[i] * 0.06 + cv * 0.35 };
  },
  bone(S) {
    const big = field(S, 'big', 151), mid = field(S, 'mid', 152), fine = field(S, 'fine', 153), st = field(S, 'streak', 154), P = voronoi(S, 30, 22, 1500, 1, mid, big, 0.01), C = voronoi(S, 5, 2, 1520, 1, mid, big, 0.05), pit = new Float32Array(S * S), cr = new Float32Array(S * S);
    const h = F32(S, (i) => { const rad = P.id[i] > 0.5 ? 0.08 + (P.id[i] - 0.5) * 0.3 : 0; pit[i] = rad ? (1 - ss(rad * 0.4, rad, P.f1[i])) * ss(-0.1, 0.6, big[i]) : 0; cr[i] = (1 - ss(0.002, 0.02, C.e[i])) * ss(-0.2, 0.5, mid[i]); return 0.6 + big[i] * 0.13 + mid[i] * 0.05 + st[i] * 0.04 + fine[i] * 0.013 - pit[i] * 0.12 - cr[i] * 0.13; });
    return { h, depth: 0.035, ao: 1.4, cav: 4.5, col: (i, c, cv, e) => { set3(c, 190, 175, 143); mul3(c, 1 + mid[i] * 0.05 + st[i] * 0.05 + fine[i] * 0.04); mix3(c, 134, 106, 70, ss(-0.2, 1.1, -big[i] + st[i] * 0.3) * 0.55); mix3(c, 60, 44, 28, clamp(cv * 0.65 + pit[i] * 0.5 + cr[i] * 0.6)); mul3(c, 1 + e * 0.12); }, rough: (i, cv) => 0.56 + mid[i] * 0.08 + fine[i] * 0.05 + cv * 0.25 };
  },
  skin(S) { // neutral: tint with opts.color
    const big = field(S, 'big', 161), mid = field(S, 'mid', 162), fine = field(S, 'fine', 163), V = voronoi(S, 54, 54, 1600, 1, mid, big, 0.01), U = voronoi(S, 18, 18, 1620, 1, big, mid, 0.04);
    const h = F32(S, (i) => 0.5 + ss(0, 0.3, V.e[i]) * 0.09 + ss(0, 0.12, U.e[i]) * 0.045 - (V.id[i] > 0.7 ? (1 - ss(0.05, 0.2, V.f1[i])) * 0.12 : 0) + big[i] * 0.12 + mid[i] * 0.07);
    return { h, depth: 0.013, ao: 2, cav: 5, col: (i, c, cv) => { set3(c, 176, 134, 110); mul3(c, 1 + big[i] * 0.05 + fine[i] * 0.03); mix3(c, 168, 98, 80, ss(0, 1.1, mid[i] + big[i] * 0.4) * 0.35); mix3(c, 150, 128, 104, ss(0.1, 1.1, -big[i]) * 0.35); mix3(c, 104, 64, 50, cv * 0.4); }, rough: (i, cv) => 0.52 + mid[i] * 0.07 + cv * 0.18 };
  },
};

/* ------------------------------------------------------------------ *
 *  Sprites (white-based where tinting makes sense, straight alpha)
 * ------------------------------------------------------------------ */
const SPR = {
  glow: [128, (x, y, r, o) => { const a = Math.max(0, 1 - r); o[3] = a * a * a * 0.75 + Math.exp(-r * r * 26) * 0.35; }],
  smoke: [256, (x, y, r, o, n) => { const d = n.big * 0.34 + n.mid * 0.16, a = (1 - ss(0.15, 0.92, r + d * 0.75)); o[3] = a * (0.7 + n.big * 0.13 + n.mid * 0.1) * (1 - ss(0.72, 0.98, r)); const s = 0.8 + n.mid * 0.08 + y * 0.16; o[0] = o[1] = o[2] = s; }],
  spark: [64, (x, y, r, o) => { const e = Math.hypot(x * 3.2, y); o[3] = clamp(Math.exp(-e * e * 7) * 1.3) * (1 - ss(0.8, 1, r)); }],
  snowflake: [128, (x, y, r, o) => { let a = Math.atan2(y, x); const k = Math.PI / 3; a = Math.abs(((a % k) + k * 1.5) % k - k / 2); const u = r * Math.cos(a), v = r * Math.sin(a); let d = (1 - ss(0.016, 0.036, v)) * (1 - ss(0.84, 0.88, u)); for (const [p, l] of [[0.3, 0.17], [0.5, 0.24], [0.68, 0.14]]) { const w = Math.abs(u - p - v * 0.58); d = Math.max(d, (1 - ss(0.016, 0.038, w)) * (1 - ss(l - 0.03, l + 0.01, v))); } o[3] = Math.max(d * 0.95, Math.exp(-r * r * 9) * 0.35); }],
  flame: [256, (x, y, r, o, n) => { const t = (y + 1) / 2, wob = n.mid * 0.16 * t + n.big * 0.22 * t, w = 0.6 * Math.pow(Math.sin(Math.PI * Math.pow(clamp(t * 0.96 + 0.02), 0.55)), 0.9) * (1 - t * 0.35), d = clamp(1 - Math.abs(x + wob) / Math.max(w, 0.001)), a = ss(0, 0.55, d + n.fine * 0.05 - t * 0.12) * (1 - ss(0.75, 1, t)) * ss(0.01, 0.16, t); const hot = clamp(d * 1.5 - t * 0.75); o[0] = 1; o[1] = lerp(0.3, 0.92, hot); o[2] = lerp(0.05, 0.62, hot * hot); o[3] = a; }],
  ring: [256, (x, y, r, o) => { const d = Math.abs(r - 0.82); o[3] = Math.exp(-d * d * 900) + Math.exp(-d * d * 60) * 0.35 * (r < 0.82 ? 1 : 0.7); o[3] *= 1 - ss(0.94, 1, r); }],
  leafp: [64, (x, y, r, o) => { const t = (y + 0.9) / 1.8, w = t > 0 && t < 1 ? Math.pow(Math.sin(Math.PI * Math.pow(t, 0.8)), 0.9) * 0.5 : 0, q = Math.abs(x) / (w || 1); o[3] = w ? 1 - ss(0.85, 1.05, q) : 0; const v = 0.82 - q * 0.15 + (1 - ss(0, 0.12, q)) * 0.2; o[0] = o[1] = o[2] = v; }],
  star: [128, (x, y, r, o) => { const f = (a, b) => Math.exp(-Math.abs(a) * 34) * Math.max(0, 1 - Math.abs(b)) ** 2; o[3] = clamp(f(x, y) + f(y, x) + Math.exp(-r * r * 38) + 0.3 * f((x + y) * 0.9, (x - y) * 1.3) + 0.3 * f((x - y) * 0.9, (x + y) * 1.3) + 0.12 * Math.max(0, 1 - r) ** 2); }],
  slash: [256, (x, y, r, o, n) => { const a = Math.atan2(y, x), t = clamp((a + 2.2) / 4.4), th = 0.36 * Math.pow(Math.sin(Math.PI * Math.pow(t, 1.5)), 1.1), q = (0.94 - r) / Math.max(th, 1e-3); const s = q > 0 && q < 1 && Math.abs(a) < 2.2 ? Math.pow(1 - q, 1.6) * ss(0, 0.1, q) : 0; o[3] = clamp(s * (0.85 + 0.35 * Math.sin(r * 130 + n.mid * 2) * q + n.big * 0.15) * ss(0, 0.25, t) + 0); }],
};
function makeSprite(name) {
  const [S, fn] = SPR[name], d = new Uint8Array(S * S * 4), o = [1, 1, 1, 0], n = { big: 0, mid: 0, fine: 0 }, B = field(256, 'big', 7), M = field(256, 'mid', 3), Fn = field(256, 'fine', 3), k = 256 / S;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const X = (x + 0.5) / S * 2 - 1, Y = (y + 0.5) / S * 2 - 1, i = (y * S + x) * 4, j = y * k * 256 + x * k; o[0] = o[1] = o[2] = 1; o[3] = 0; n.big = B[j]; n.mid = M[j]; n.fine = Fn[j]; fn(X, Y, Math.hypot(X, Y), o, n); for (let c = 0; c < 4; c++) d[i + c] = clamp(o[c]) * 255; if (x === 0 || y === 0 || x === S - 1 || y === S - 1) d[i + 3] = 0; }
  const t = dataTex(d, S, true, true); t.anisotropy = 1; t.name = 'sprite:' + name; return t;
}

/* ------------------------------------------------------------------ *
 *  World-space shaders. Normals use the surface-gradient framework: each
 *  projection contributes a height gradient lifted to world space, so there
 *  are no tangent frames and no mirrored seams.
 * ------------------------------------------------------------------ */
const VPARS = /* glsl */`
varying vec3 vTxP;
#ifdef TX_LOCAL
varying vec3 vTxN; varying mat3 vTxM;
#endif
#ifdef TX_TERRAIN
attribute float aMask; varying float vTxMask;
#endif
#include <common>`;
const VMAIN = /* glsl */`
#include <project_vertex>
{
  mat4 txM = modelMatrix;
  #ifdef USE_BATCHING
    txM = txM * batchingMatrix;
  #endif
  #ifdef USE_INSTANCING
    txM = txM * instanceMatrix;
  #endif
  #ifdef TX_LOCAL
    vec3 txS = vec3( length( txM[0].xyz ), length( txM[1].xyz ), length( txM[2].xyz ) );
    vTxP = transformed * txS; vTxN = objectNormal / txS;
    vTxM = mat3( viewMatrix ) * mat3( txM[0].xyz / txS.x, txM[1].xyz / txS.y, txM[2].xyz / txS.z );
  #else
    vTxP = ( txM * vec4( transformed, 1.0 ) ).xyz;
  #endif
  #ifdef TX_TERRAIN
    vTxMask = aMask;
  #endif
}`;
const FPARS = /* glsl */`
#include <common>
varying vec3 vTxP;
#ifdef TX_LOCAL
varying vec3 vTxN; varying mat3 vTxM;
#endif
#ifdef TX_TERRAIN
varying float vTxMask;
#endif
uniform sampler2D txA0; uniform sampler2D txN0;
#ifdef TX_L1
uniform sampler2D txA1; uniform sampler2D txN1;
#endif
#ifdef TX_L2
uniform sampler2D txA2; uniform sampler2D txN2;
#endif
#ifdef TX_EMI
uniform sampler2D txE;
#endif
uniform vec4 txScale; // base, top|slope, extra, far ratio
uniform vec4 txK;     // normal strength, top amount, macro strength, sharpness
uniform vec4 txK2;    // slope start, slope end (as normal.y), wetness, ao strength
struct TxL { vec4 a; vec3 g; vec2 ra; };
float txH( vec3 p ) { p = fract( p * vec3( .1031, .1030, .0973 ) ); p += dot( p, p.yxz + 33.33 ); return fract( ( p.x + p.y ) * p.z ); }
float txNoise( vec3 p ) { vec3 i = floor( p ), f = fract( p ); f = f * f * ( 3. - 2. * f );
  return mix( mix( mix( txH( i ), txH( i + vec3( 1, 0, 0 ) ), f.x ), mix( txH( i + vec3( 0, 1, 0 ) ), txH( i + vec3( 1, 1, 0 ) ), f.x ), f.y ), mix( mix( txH( i + vec3( 0, 0, 1 ) ), txH( i + vec3( 1, 0, 1 ) ), f.x ), mix( txH( i + vec3( 0, 1, 1 ) ), txH( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z ); }
vec2 txGr( vec4 n ) { vec2 t = n.xy * 2. - 1.; return t / sqrt( max( 0.04, 1. - dot( t, t ) ) ); }
void txAdd( sampler2D A, sampler2D N, vec2 uv, vec2 dx, vec2 dy, vec3 U, vec3 V, float w, inout TxL o ) {
  vec4 n = textureGrad( N, uv, dx, dy ); vec2 g = txGr( n );
  o.a += textureGrad( A, uv, dx, dy ) * w; o.g += ( U * g.x + V * g.y ) * w; o.ra += n.zw * w;
}
void txTri( sampler2D A, sampler2D N, vec3 p, vec3 dx, vec3 dy, vec3 w, float s, float k, inout TxL o ) {
  p *= s; dx *= s; dy *= s;
  if ( w.x > .004 ) txAdd( A, N, p.zy, dx.zy, dy.zy, vec3( 0, 0, 1 ), vec3( 0, 1, 0 ), w.x * k, o );
  if ( w.y > .004 ) txAdd( A, N, p.xz + .37, dx.xz, dy.xz, vec3( 1, 0, 0 ), vec3( 0, 0, 1 ), w.y * k, o );
  if ( w.z > .004 ) txAdd( A, N, p.xy + .71, dx.xy, dy.xy, vec3( 1, 0, 0 ), vec3( 0, 1, 0 ), w.z * k, o );
}
#ifdef TX_TERRAIN
#define TX_WP txPw
#else
#define TX_WP vTxP
#endif
#define txZero TxL( vec4( 0 ), vec3( 0 ), vec2( 0 ) )
// near scale, cross-fading to a larger scale in the distance so repeats never line up
TxL txTriD( sampler2D A, sampler2D N, vec3 p, vec3 dx, vec3 dy, vec3 w, float s, float far ) {
  TxL o = txZero; if ( far < .99 ) txTri( A, N, p, dx, dy, w, s, 1. - far, o ); if ( far > .01 ) txTri( A, N, p + 3.7, dx, dy, w, s * txScale.w, far, o ); return o; }
// ground: two rotated scales mixed by noise, biased to the larger one far away
TxL txGround( sampler2D A, sampler2D N, vec3 p, vec3 dx, vec3 dy, float s, float m ) {
  TxL o = txZero; const mat2 R = mat2( .8, .6, -.6, .8 );
  if ( m < .99 ) txAdd( A, N, p.xz * s, dx.xz * s, dy.xz * s, vec3( 1, 0, 0 ), vec3( 0, 0, 1 ), 1. - m, o );
  if ( m > .01 ) { float t = s * txScale.w; txAdd( A, N, R * p.xz * t + .43, R * dx.xz * t, R * dy.xz * t, vec3( .8, 0, -.6 ), vec3( .6, 0, .8 ), m, o ); }
  return o; }
float txHB( float t, float ha, float hb ) { return smoothstep( -.22, .22, t * 2. - 1. + ( hb - ha ) * .75 ); }
TxL txMix( TxL a, TxL b, float t ) { return TxL( mix( a.a, b.a, t ), mix( a.g, b.g, t ), mix( a.ra, b.ra, t ) ); }
#ifdef TX_EMI
vec3 txEmi( vec3 p, vec3 dx, vec3 dy, vec3 w, float s, float far ) { vec3 e = vec3( 0 );
  for ( int i = 0; i < 2; i ++ ) { float k = i == 0 ? 1. - far : far; if ( k < .01 ) continue; float q = i == 0 ? s : s * txScale.w; vec3 P = ( i == 0 ? p : p + 3.7 ) * q, X = dx * q, Y = dy * q;
    if ( w.x > .004 ) e += textureGrad( txE, P.zy, X.zy, Y.zy ).rgb * w.x * k;
    if ( w.y > .004 ) e += textureGrad( txE, P.xz + .37, X.xz, Y.xz ).rgb * w.y * k;
    if ( w.z > .004 ) e += textureGrad( txE, P.xy + .71, X.xy, Y.xy ).rgb * w.z * k; }
  return e; }
#endif`;
const FMAP = /* glsl */`
#ifdef TX_LOCAL
  vec3 txN = normalize( vTxN );
  #ifdef DOUBLE_SIDED
    if ( ! gl_FrontFacing ) txN = - txN;
  #endif
#else
  #ifdef FLAT_SHADED
    vec3 txVn = normalize( cross( dFdx( vViewPosition ), dFdy( vViewPosition ) ) );
  #else
    vec3 txVn = normalize( vNormal );
    #ifdef DOUBLE_SIDED
      if ( ! gl_FrontFacing ) txVn = - txVn;
    #endif
  #endif
  vec3 txN = inverseTransformDirection( txVn, viewMatrix );
#endif
vec3 txDx = dFdx( vTxP ), txDy = dFdy( vTxP );
vec3 txW = max( abs( txN ) - .12, 0. ); txW = pow( txW, vec3( txK.w ) ); txW /= max( txW.x + txW.y + txW.z, 1e-5 );
float txDist = length( vViewPosition );
float txM1 = txNoise( vTxP * .11 ), txM2 = txNoise( vTxP * .43 + 7. ), txM3 = txNoise( vTxP * .029 + 3. );
float txMac = ( txM1 * .5 + txM2 * .25 + txM3 * .45 ) - .6; // about -.6..+.6
vec3 txPw = vTxP + vec3( 0., ( txM1 + txM3 * 2. - 1.5 ) * .9, 0. ); // bends strata so side projections never repeat in straight rows
float txFar = smoothstep( 14., 60., txDist ) * .8;
vec3 txEm = vec3( 0 );
#ifdef TX_TERRAIN
  float txMx = clamp( smoothstep( .38, .62, txM2 * .5 + txM1 * .5 ) * .55 + txFar * .5, 0., .9 );
  TxL txR = txGround( txA0, txN0, vTxP, txDx, txDy, txScale.x, txMx );
  #ifdef TX_L2
    if ( vTxMask > .01 ) {
      TxL txX = txGround( txA2, txN2, vTxP, txDx, txDy, txScale.z, txMx );
      float txT = txHB( clamp( vTxMask + txMac * .35 * ( 1. - abs( vTxMask * 2. - 1. ) ), 0., 1. ), txR.a.a, txX.a.a );
      txR = txMix( txR, txX, txT );
      #if defined( TX_EMI ) && TX_EMI == 2
        { vec2 q = vTxP.xz * txScale.z; mat2 R = mat2( .8, .6, -.6, .8 ); float t = txScale.w; txEm = mix( textureGrad( txE, q, txDx.xz * txScale.z, txDy.xz * txScale.z ).rgb, textureGrad( txE, R * q * t + .43, R * txDx.xz * txScale.z * t, R * txDy.xz * txScale.z * t ).rgb, txMx ) * txT; }
      #endif
    }
  #endif
  float txSl = 1. - smoothstep( txK2.y, txK2.x, txN.y + txMac * .16 );
  if ( txSl > .005 ) {
    TxL txX = txTriD( txA1, txN1, TX_WP, txDx, txDy, txW, txScale.y, txFar );
    float txT = txHB( txSl, txR.a.a, txX.a.a ); txR = txMix( txR, txX, txT ); txEm *= 1. - txT;
  }
#else
  TxL txR = txTriD( txA0, txN0, vTxP, txDx, txDy, txW, txScale.x, txFar );
  #if defined( TX_EMI ) && TX_EMI == 0
    txEm = txEmi( vTxP, txDx, txDy, txW, txScale.x, txFar );
  #endif
  #ifdef TX_L1
    vec3 txP1 = normalize( txN + ( txR.g - txN * dot( txN, txR.g ) ) * .8 );
    float txE1 = mix( 1.12, -.12, txK.y );
    float txTp = smoothstep( txE1 - .2, txE1 + .2, ( txN.y * .62 + txP1.y * .38 ) + txMac * .3 + ( .5 - txR.a.a ) * .22 );
    if ( txTp > .004 ) {
      TxL txX = txTriD( txA1, txN1, TX_WP, txDx, txDy, txW, txScale.y, txFar );
      float txT = txHB( txTp, txR.a.a * .6 + .2, txX.a.a ); txX.g += txR.g * .25; txR = txMix( txR, txX, txT ); txEm *= 1. - txT;
    }
  #endif
#endif
vec3 txTint = 1. + txK.z * ( txMac * vec3( 1., .97, .9 ) + ( txM3 - .5 ) * vec3( .28, .0, -.28 ) );
diffuseColor.rgb *= txR.a.rgb * max( txTint, 0.2 );
float txWet = txK2.z * smoothstep( .42, .62, txM1 * .6 + txM3 * .4 ) * smoothstep( .75, .97, txN.y ) * ( 1. - txR.a.a * .6 );
diffuseColor.rgb *= 1. - .4 * txWet;
float txRough = mix( clamp( txR.ra.x * ( 1. + txMac * .12 ), .03, 1. ), .12, txWet );
float txAo = mix( 1., txR.ra.y, txK2.w );
vec3 txG = txR.g * txK.x * ( 1. - .8 * txWet );
vec3 txNp = normalize( txN + txG - txN * dot( txN, txG ) );`;

function injectShader(mat, uniforms, defs) {
  mat.defines = { ...mat.defines, ...defs }; mat.txUniforms = uniforms;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', VPARS).replace('#include <project_vertex>', VMAIN);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', FPARS).replace('#include <map_fragment>', FMAP)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( roughness * txRough, .03, 1. );')
      .replace('#include <normal_fragment_maps>', defs.TX_LOCAL !== undefined ? 'normal = normalize( vTxM * txNp );' : 'normal = normalize( ( viewMatrix * vec4( txNp, 0. ) ).xyz );')
      .replace('#include <emissivemap_fragment>', defs.TX_EMI !== undefined ? 'totalEmissiveRadiance *= txEm;' : '#include <emissivemap_fragment>')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= txAo; reflectedLight.indirectSpecular *= txAo; reflectedLight.directDiffuse *= mix( 1., txAo, .35 ); reflectedLight.directSpecular *= txAo;');
  };
  mat.customProgramCacheKey = () => 'lumen-tx-' + Object.entries(defs).join('|');
}

/* ------------------------------------------------------------------ */
export function createTextures(renderer) {
  const sets = new Map(), reps = new Map(), sprites = new Map(); let size = 512, warned = new Set();
  const maxAniso = renderer?.capabilities?.getMaxAnisotropy?.() ?? ANISO;
  const key = (name) => { if (GEN[name]) return name; if (!warned.has(name)) { warned.add(name); console.warn(`[textures] unknown set "${name}", using rock`); } return 'rock'; };
  function get(name) {
    name = key(name); let s = sets.get(name); if (s) return s;
    s = build(size, GEN[name](size)); s.name = name; for (const k of ['map', 'normalMap', 'roughnessMap', 'emissiveMap']) if (s[k]) { s[k].name = name + ':' + k; s[k].anisotropy = Math.min(ANISO, maxAniso); }
    sets.set(name, s); return s;
  }
  function repeated(set, repeat) {
    let x = 1, y = 1; if (Array.isArray(repeat)) [x, y] = repeat; else if (repeat && repeat.isVector2) { x = repeat.x; y = repeat.y; } else if (repeat) x = y = repeat; if (x === 1 && y === 1) return set;
    const k = `${set.name}|${x}|${y}`; let r = reps.get(k); if (r) return r; r = {}; const seen = new Map();
    for (const m of ['map', 'normalMap', 'roughnessMap', 'aoMap', 'metalnessMap', 'emissiveMap']) if (set[m]) { let t = seen.get(set[m]); if (!t) { t = set[m].clone(); t.repeat.set(x, y); if (!set.cutout) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true; seen.set(set[m], t); } r[m] = t; }
    reps.set(k, r); return r;
  }
  const v2 = (n, d = 1) => (n === undefined ? new THREE.Vector2(d, d) : n.isVector2 ? n.clone() : Array.isArray(n) ? new THREE.Vector2(n[0], n[1]) : new THREE.Vector2(n, n));
  function material(name, opts = {}) {
    const { repeat, normalScale, physical, ...rest } = opts, set = get(name), t = repeated(set, repeat);
    const p = { map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, aoMap: t.aoMap, roughness: 1, metalness: set.metalness, normalScale: v2(normalScale) };
    if (t.metalnessMap) p.metalnessMap = t.metalnessMap; if (t.emissiveMap) { p.emissiveMap = t.emissiveMap; p.emissive = 0xffffff; p.emissiveIntensity = 2; }
    if (set.cutout) { p.alphaTest = 0.4; p.side = THREE.DoubleSide; }
    const m = new (physical ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial)({ ...p, ...rest }); m.name = 'tex:' + set.name; return m;
  }
  function world(names, o, terrain, make) {
    const own = ['scale', 'top', 'topAmount', 'topScale', 'macro', 'normalScale', 'normalStrength', 'local', 'sharpness', 'base', 'slope', 'extra', 'slopeScale', 'extraScale', 'slopeStart', 'slopeEnd', 'wet', 'ao', 'farRatio', 'repeat', 'map', 'normalMap', 'roughnessMap', 'aoMap', 'physical'], rest = {};
    for (const k in o) if (!own.includes(k)) rest[k] = o[k];
    const defs = {}, u = {}, scale = o.scale ?? 0.3; let emi = -1;
    names.forEach((n, i) => { if (!n) return; const s = get(n), p = pack(s); u['txA' + i] = { value: p.a }; u['txN' + i] = { value: p.n }; if (i) defs['TX_L' + i] = ''; if (p.e && (terrain ? i === 2 : i === 0)) { emi = i; u.txE = { value: p.e }; } });
    if (emi >= 0) defs.TX_EMI = emi; if (terrain) defs.TX_TERRAIN = ''; if (o.local) defs.TX_LOCAL = '';
    const ns = o.normalStrength ?? o.normalScale ?? 1;
    u.txScale = { value: new THREE.Vector4(scale, (terrain ? o.slopeScale : o.topScale) ?? scale, o.extraScale ?? scale, o.farRatio ?? (terrain ? 0.43 : 0.31)) };
    u.txK = { value: new THREE.Vector4(typeof ns === 'number' ? ns : ns.x ?? ns[0], o.topAmount ?? 0.5, o.macro ?? 0.42, o.sharpness ?? 5) };
    u.txK2 = { value: new THREE.Vector4(o.slopeStart ?? 0.82, o.slopeEnd ?? 0.6, o.wet ?? 0, o.ao ?? 1) };
    const base = get(names[0]), p = { roughness: 1, metalness: base.metalness }; if (emi >= 0) { p.emissive = 0xffffff; p.emissiveIntensity = 2; }
    const m = new (o.physical ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial)({ ...p, ...rest }); m.name = (terrain ? 'terrain:' : 'tri:') + names.filter(Boolean).join('+');
    injectShader(m, u, defs);
    m.clone = () => { const c = make(), inj = [c.onBeforeCompile, c.customProgramCacheKey]; c.copy(m); c.defines = { ...m.defines }; [c.onBeforeCompile, c.customProgramCacheKey] = inj; return c; };
    return m;
  }
  const triplanar = (name, o = {}) => world([name, o.top], o, false, () => triplanar(name, o));
  const terrain = (o = {}) => world([o.base ?? 'grass', o.slope ?? 'cliff', o.extra], o, true, () => terrain(o));
  function sprite(name) { if (!SPR[name]) { console.warn(`[textures] unknown sprite "${name}", using glow`); name = 'glow'; } let t = sprites.get(name); if (!t) sprites.set(name, t = makeSprite(name)); return t; }
  /** generate sets one per frame so a loading bar can move */
  async function preload(names, onProgress) { let i = 0; for (const n of names) { get(n); onProgress?.(++i / names.length); await new Promise((r) => setTimeout(r)); } }
  /** 512 (default) or 1024; only affects sets not generated yet */
  const setSize = (s) => { size = s >= 1024 ? 1024 : s <= 256 ? 256 : 512; };
  return { get, material, triplanar, terrain, sprite, preload, setSize, names: Object.keys(GEN), spriteNames: Object.keys(SPR) };
}
