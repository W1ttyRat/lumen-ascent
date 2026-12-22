// The Lumen Warden: skinned plate-armour knight, IK pose rig, verlet cape, energy-vein shader.
import * as THREE from 'three';
import { clamp, lerp, smoothstep, damp, rng } from './util.js';
import { createRegalia } from './regalia.js';

const D = Math.PI / 180, TAU = Math.PI * 2;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const { sin, cos, abs, exp, pow, sqrt, max, min, sign, PI } = Math;
const gau = (x, w) => exp(-(x * x) / (w * w));

/* ------------------------------------------------------------------ skins; the wings and horns of the later ones are in regalia.js */
const SKINS = {
  aurora: { a: 0x12e6ff, b: 0x18ff9a, metal: 0x66727f, trim: 0x9a8d78, cloth: 0x143642, rainbow: 0 },
  solar: { a: 0xffc23a, b: 0xff8a10, metal: 0x75665a, trim: 0xc08a3c, cloth: 0x4a2a0a, rainbow: 0 },
  void: { a: 0x8a3bff, b: 0xff38d8, metal: 0x5f5876, trim: 0x8d7fae, cloth: 0x2a1a49, rainbow: 0 },
  crimson: { a: 0xff1a22, b: 0xff5a18, metal: 0x685a5e, trim: 0xa0664e, cloth: 0x560b10, rainbow: 0 },
  prism: { a: 0xffffff, b: 0xffffff, metal: 0x747c8b, trim: 0xb79a63, cloth: 0x4a5070, rainbow: 1 },
  wild: { a: 0x7dff4a, b: 0xffe08a, metal: 0x5a5240, trim: 0x8a6a3a, cloth: 0x1c3a14, rainbow: 0 },
  rime: { a: 0xbff2ff, b: 0x5ab4ff, metal: 0x8a9cae, trim: 0xd8ecf6, cloth: 0x1e4a72, rainbow: 0 },
  seraph: { a: 0xfff0b8, b: 0xffc04a, metal: 0xd6d2c6, trim: 0xe0b050, cloth: 0xb8a888, rainbow: 0 },
  widow: { a: 0xff2a50, b: 0xff7a9a, metal: 0x1e1a20, trim: 0x5a1a28, cloth: 0x14060c, rainbow: 0 },
  foxfire: { a: 0x4ab8ff, b: 0xb8f0ff, metal: 0xc4ccd6, trim: 0xb83a30, cloth: 0xa02820, rainbow: 0 },
  dragon: { a: 0xff6a14, b: 0xffc83a, metal: 0x2e2422, trim: 0x8a3a18, cloth: 0x4a0e06, rainbow: 0 },
  blood: { a: 0xff0a28, b: 0xff4a4a, metal: 0x1a0c10, trim: 0x9a1420, cloth: 0x3a0008, rainbow: 0 },
};
const TIER_TRIM = [0x6f757c, 0x92704a, 0xa4a9b2, 0xb88f48, 0xd9a850];

/* --------------------------------------------------------- shared textures */
const N = 4, S = 512, PAD = 0.012;
const C = { breast: 0, back: 1, paul: 2, vamb: 3, cuisse: 4, greave: 5, skull: 6, face: 7, tasset: 8, lame: 9, abdo: 10, rere: 11, blade: 12, trim: 13, cop: 14, solid: 15 };
let TEX = null;

function buildAtlas() {
  const W = N * S, mk = (fill) => { const c = document.createElement('canvas'); c.width = c.height = W; const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = fill; x.fillRect(0, 0, W, W); x.lineCap = 'round'; x.lineJoin = 'round'; return x; };
  const h = mk('#808080'), g = mk('#000'), g2 = mk('#000'), t = mk('#000');
  const all = [h, g, g2, t], R = rng(77);
  const cell = (i, fn, mirror = false) => {
    for (const x of all) { x.save(); x.beginPath(); x.rect((i % N) * S, (i / N | 0) * S, S, S); x.clip(); x.translate((i % N) * S, (i / N | 0) * S); x.scale(S, S); }
    fn();
    if (mirror) { for (const x of all) { x.translate(1, 0); x.scale(-1, 1); } fn(); }
    for (const x of all) x.restore();
  };
  const st = (x, path, w, col) => { x.beginPath(); path(x); x.lineWidth = w; x.strokeStyle = col; x.stroke(); };
  const pts = (...a) => (x) => { x.moveTo(a[0], a[1]); if (a.length === 4) x.lineTo(a[2], a[3]); else if (a.length === 6) x.quadraticCurveTo(a[2], a[3], a[4], a[5]); else if (a.length === 8) x.bezierCurveTo(a[2], a[3], a[4], a[5], a[6], a[7]); else for (let i = 2; i < a.length; i += 2) x.lineTo(a[i], a[i + 1]); };
  // engraved channel with raised lips and a glowing thread at its bottom
  const chan = (p, w = 0.008, tier2 = false) => { st(h, p, w * 5.2, '#a6a6a6'); st(h, p, w * 3.4, '#2c2c2c'); st(tier2 ? g2 : g, p, w, '#fff'); st(t, p, w * 3.4, '#000'); };
  const inlay = (p, w = 0.007) => { w *= 1.55; st(h, p, w * 2, '#4c4c4c'); st(h, p, w, '#cacaca'); st(t, p, w, '#fff'); };
  const groove = (p, w = 0.007) => { st(h, p, w * 3, '#959595'); st(h, p, w * 1.3, '#404040'); };
  const ridge = (p, w = 0.02) => { st(h, p, w * 1.6, '#8c8c8c'); st(h, p, w, '#aaaaaa'); st(h, p, w * 0.4, '#d0d0d0'); };
  const frame = (w = 0.035, riv = 9) => {
    const r = (d) => (x) => x.rect(d, d, 1 - 2 * d, 1 - 2 * d);
    st(t, r(w * 0.5), w, '#fff'); st(h, r(w * 0.5), w, '#b4b4b4'); st(h, r(w * 1.12), w * 0.34, '#303030');
    for (let i = 0; i < riv; i++) { const q = (i + 0.5) / riv; for (const [a, b] of [[q, w * 2.1], [q, 1 - w * 2.1]]) { h.fillStyle = '#4a4a4a'; h.beginPath(); h.arc(a, b, 0.0115, 0, TAU); h.fill(); h.fillStyle = '#e4e4e4'; h.beginPath(); h.arc(a, b, 0.0075, 0, TAU); h.fill(); t.fillStyle = '#fff'; t.beginPath(); t.arc(a, b, 0.0075, 0, TAU); t.fill(); } }
  };
  const scroll = (x0, y0, r, a0, turns, dir = 1, w = 0.006) => { inlay((x) => { for (let i = 0; i <= 40; i++) { const q = i / 40, a = a0 + dir * q * turns * TAU, rr = r * (1 - q * 0.88); const px = x0 + cos(a) * rr, py = y0 + sin(a) * rr; i ? x.lineTo(px, py) : x.moveTo(px, py); } }, w); };
  const vine = (p0, p1, bend, n, r, w = 0.0055) => { const [x0, y0] = p0, [x1, y1] = p1, dx = x1 - x0, dy = y1 - y0; const cxp = (x0 + x1) / 2 - dy * bend, cyp = (y0 + y1) / 2 + dx * bend; inlay(pts(x0, y0, cxp, cyp, x1, y1), w); for (let i = 1; i <= n; i++) { const q = i / (n + 1), x = (1 - q) * (1 - q) * x0 + 2 * q * (1 - q) * cxp + q * q * x1, y = (1 - q) * (1 - q) * y0 + 2 * q * (1 - q) * cyp + q * q * y1, sd = i % 2 ? 1 : -1, rr = r * (1 - 0.4 * q), L = Math.hypot(dx, dy), nx = -dy / L * sd, ny = dx / L * sd; scroll(x + nx * rr, y + ny * rr, rr, Math.atan2(-ny, -nx), 1.35, sd, w * 0.9); } };
  const rune = (x, y, s, tier2 = false) => { const q = (a, b) => [x + a * s * 0.5, y + b * s]; const top = q(0, 0.5), bot = q(0, -0.5), segs = [[bot, top]]; const n = 2 + (R() * 2 | 0); for (let i = 0; i < n; i++) { const y0 = R() - 0.5, sd = R() < 0.5 ? -1 : 1; segs.push([q(0, y0), q(sd * 0.9, clamp(y0 + (R() < 0.5 ? 0.3 : -0.3), -0.5, 0.5))]); } for (const [a, b] of segs) chan(pts(...a, ...b), s * 0.075, tier2); };
  const poly = (x, p, col) => { x.fillStyle = col; x.beginPath(); p.forEach((q, i) => (i ? x.lineTo(...q) : x.moveTo(...q))); x.closePath(); x.fill(); };

  cell(C.breast, () => {
    groove(pts(0.06, 0.36, 0.26, 0.2, 0.47, 0.34), 0.008);
    vine([0.15, 0.4], [0.36, 0.78], 0.25, 5, 0.052);
    chan(pts(0.455, 0.64, 0.4, 0.8, 0.27, 0.93), 0.0085);
    chan(pts(0.44, 0.58, 0.3, 0.6, 0.2, 0.53, 0.06, 0.62), 0.0075);
    chan(pts(0.45, 0.53, 0.38, 0.36, 0.2, 0.28, 0.06, 0.24), 0.0085);
    chan(pts(0.475, 0.5, 0.45, 0.3, 0.42, 0.07), 0.007);
    chan(pts(0.3, 0.605, 0.24, 0.72, 0.13, 0.74), 0.005, true);
    chan(pts(0.3, 0.325, 0.27, 0.2, 0.3, 0.08), 0.005, true);
  }, true);
  cell(C.breast, () => { for (let i = 0; i < 4; i++) rune(0.5, 0.4 - i * 0.085, 0.05); frame(0.026, 13); });
  cell(C.back, () => {
    chan(pts(0.485, 0.9, 0.36, 0.86, 0.22, 0.7, 0.1, 0.42), 0.008); chan(pts(0.485, 0.7, 0.4, 0.62, 0.3, 0.44, 0.24, 0.12), 0.0075);
    chan(pts(0.485, 0.5, 0.44, 0.4, 0.4, 0.12), 0.006, true); groove(pts(0.08, 0.3, 0.25, 0.5, 0.45, 0.3)); vine([0.14, 0.2], [0.34, 0.66], 0.3, 4, 0.05);
  }, true);
  cell(C.back, () => { chan(pts(0.5, 0.06, 0.5, 0.94), 0.008); frame(0.026, 13); });
  cell(C.paul, () => { chan(pts(0.5, 0.14, 0.36, 0.3, 0.2, 0.34, 0.1, 0.62), 0.009); vine([0.42, 0.42], [0.2, 0.84], -0.25, 4, 0.06, 0.007); chan(pts(0.5, 0.84, 0.36, 0.86, 0.26, 0.92), 0.006, true); groove(pts(0.06, 0.2, 0.3, 0.12, 0.5, 0.06)); }, true);
  cell(C.paul, () => { chan(pts(0.5, 0.14, 0.5, 0.86), 0.009); ridge(pts(0.5, 0.9, 0.5, 0.96), 0.03); frame(0.034, 9); });
  cell(C.vamb, () => { chan(pts(0.5, 0.1, 0.38, 0.3, 0.38, 0.6, 0.44, 0.92), 0.011); groove(pts(0.12, 0.1, 0.28, 0.5, 0.14, 0.9), 0.011); vine([0.24, 0.14], [0.24, 0.86], 0.05, 6, 0.045, 0.008); }, true);
  cell(C.vamb, () => { for (let i = 0; i < 4; i++) rune(0.5, 0.3 + i * 0.13, 0.075, i > 1); frame(0.04, 7); });
  cell(C.cuisse, () => { chan(pts(0.485, 0.92, 0.36, 0.76, 0.32, 0.4, 0.46, 0.08), 0.009); vine([0.16, 0.12], [0.2, 0.86], 0.1, 6, 0.05, 0.007); groove(pts(0.27, 0.06, 0.2, 0.5, 0.3, 0.94), 0.009); chan(pts(0.36, 0.68, 0.24, 0.6, 0.1, 0.66), 0.005, true); }, true);
  cell(C.cuisse, () => { ridge(pts(0.5, 0.1, 0.5, 0.9), 0.03); rune(0.5, 0.52, 0.1, true); frame(0.034, 9); });
  cell(C.greave, () => { chan(pts(0.47, 0.95, 0.43, 0.7, 0.42, 0.35, 0.47, 0.05), 0.009); chan(pts(0.43, 0.62, 0.3, 0.5, 0.26, 0.3, 0.24, 0.05), 0.006, true); vine([0.3, 0.6], [0.2, 0.92], 0.2, 3, 0.05, 0.008); groove(pts(0.34, 0.06, 0.32, 0.5, 0.38, 0.92), 0.009); }, true);
  cell(C.greave, () => { ridge(pts(0.5, 0.06, 0.5, 0.94), 0.034); frame(0.034, 9); });
  cell(C.skull, () => { chan(pts(0.46, 0.03, 0.43, 0.3, 0.36, 0.6, 0.34, 0.9), 0.006); vine([0.4, 0.12], [0.24, 0.32], 0.2, 4, 0.035, 0.005); groove(pts(0.02, 0.5, 0.2, 0.42, 0.42, 0.5)); chan(pts(0.02, 0.14, 0.12, 0.2, 0.25, 0.1), 0.005, true); }, true);
  cell(C.face, () => {
    for (let i = 0; i < 4; i++) { const y = 0.24 + i * 0.105, p = pts(0.385 - i * 0.012, y - 0.03, 0.44, y + 0.012); st(h, p, 0.034, '#b0b0b0'); st(h, p, 0.022, '#101010'); st(g, p, 0.007, '#b0b0b0'); }
    chan(pts(0.33, 0.06, 0.28, 0.3, 0.22, 0.5, 0.06, 0.62), 0.0065); vine([0.12, 0.24], [0.24, 0.78], -0.2, 4, 0.04, 0.0055); ridge(pts(0.49, 0.9, 0.36, 0.86, 0.22, 0.88), 0.018);
  }, true);
  cell(C.face, () => { ridge(pts(0.5, 0.04, 0.5, 0.96), 0.02); frame(0.026, 0); });
  cell(C.tasset, () => { chan(pts(0.5, 0.14, 0.2, 0.34, 0.24, 0.6, 0.5, 0.86), 0.01); vine([0.13, 0.3], [0.13, 0.88], -0.05, 4, 0.045, 0.008); }, true);
  cell(C.tasset, () => { rune(0.5, 0.52, 0.2); frame(0.045, 5); });
  cell(C.lame, () => { chan(pts(0.05, 0.42, 0.95, 0.42), 0.012, true); for (let i = 0; i < 9; i++) scroll(0.1 + i * 0.1, 0.68, 0.045, i % 2 ? 0 : PI, 1.3, i % 2 ? 1 : -1, 0.011); frame(0.06, 13); });
  cell(C.abdo, () => { groove(pts(0.06, 0.7, 0.28, 0.6, 0.5, 0.78), 0.011); groove(pts(0.06, 0.4, 0.28, 0.32, 0.5, 0.48), 0.011); chan(pts(0.42, 0.95, 0.42, 0.6, 0.3, 0.4, 0.28, 0.05), 0.009); vine([0.14, 0.12], [0.14, 0.9], 0.05, 5, 0.04, 0.007); }, true);
  cell(C.abdo, () => { ridge(pts(0.5, 0.06, 0.5, 0.94), 0.02); frame(0.03, 13); });
  cell(C.rere, () => { chan(pts(0.5, 0.94, 0.34, 0.7, 0.34, 0.3, 0.5, 0.06), 0.012); groove(pts(0.14, 0.05, 0.2, 0.5, 0.14, 0.95), 0.012); }, true);
  cell(C.rere, () => { scroll(0.5, 0.5, 0.09, 0, 1.6, 1, 0.012); frame(0.045, 7); });
  cell(C.blade, () => { // u across, v along
    h.fillStyle = '#5a5a5a'; h.fillRect(0.36, 0, 0.28, 0.9); st(h, pts(0.36, 0, 0.36, 0.9, 0.5, 0.96, 0.64, 0.9, 0.64, 0), 0.03, '#a8a8a8');
    st(g, pts(0.5, 0, 0.5, 0.93), 0.06, '#fff'); st(g, pts(0.012, 0, 0.012, 1), 0.05, '#fff'); st(g, pts(0.988, 0, 0.988, 1), 0.05, '#fff');
    for (let i = 0; i < 15; i++) { const y = 0.06 + i * 0.055, s = 0.012; for (const q of [0.25, 0.75]) { const k = R(); st(g2, pts(q, y - s, q, y + s), 0.02, '#fff'); st(g2, pts(q, y, q + (k < 0.5 ? 0.06 : -0.06), y + (k < 0.25 || k > 0.75 ? s : -s)), 0.016, '#fff'); } }
  });
  cell(C.trim, () => { t.fillStyle = '#fff'; t.fillRect(0, 0, 1, 1); });
  cell(C.cop, () => {
    const c = 0.5; for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; inlay(pts(c + cos(a) * 0.2, c + sin(a) * 0.2, c + cos(a + 0.14) * 0.3, c + sin(a + 0.14) * 0.3, c + cos(a) * 0.4, c + sin(a) * 0.4), 0.012); }
    chan((x) => x.arc(c, c, 0.15, 0, TAU), 0.013); st(h, (x) => x.arc(c, c, 0.05, 0, TAU), 0.07, '#d0d0d0'); st(t, (x) => x.arc(c, c, 0.03, 0, TAU), 0.07, '#fff'); frame(0.045, 5);
  });
  // eyes (lower half) / gem (upper-left) / full (upper-right)
  cell(C.solid, () => { for (const s of [-1, 1]) poly(g, [[0.5 + s * 0.07, 0.14], [0.5 + s * 0.12, 0.33], [0.5 + s * 0.34, 0.4], [0.5 + s * 0.44, 0.38], [0.5 + s * 0.3, 0.2]], '#fff'); g.fillStyle = '#fff'; g.fillRect(0, 0.5, 1, 0.5); });

  const px = (x) => x.getImageData(0, 0, W, W).data; const H = px(h), GL = px(g), G2 = px(g2), T = px(t);
  let a = new Float32Array(W * W), b = new Float32Array(W * W);
  for (let i = 0; i < W * W; i++) a[i] = H[i * 4] / 255;
  for (let k = 0; k < 2; k++) { // small blur bevels the engraving walls
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const i = y * W + x; b[i] = (a[i] * 2 + a[x ? i - 1 : i] + a[x < W - 1 ? i + 1 : i]) * 0.25; }
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const i = y * W + x; a[i] = (b[i] * 2 + b[y ? i - W : i] + b[y < W - 1 ? i + W : i]) * 0.25; }
  }
  const o1 = new Uint8Array(W * W * 4), o2 = new Uint8Array(W * W * 4);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, j = i * 4, xl = x ? i - 1 : i, xr = x < W - 1 ? i + 1 : i, yl = y ? i - W : i, yr = y < W - 1 ? i + W : i;
    let nx = (a[xl] - a[xr]) * 3.2, ny = (a[yl] - a[yr]) * 3.2; const L = 1 / sqrt(nx * nx + ny * ny + 1);
    o1[j] = nx * L * 127 + 128; o1[j + 1] = ny * L * 127 + 128; o1[j + 2] = GL[j]; o1[j + 3] = T[j];
    const av = (a[max(0, i - 5)] + a[min(W * W - 1, i + 5)] + a[max(0, i - 5 * W)] + a[min(W * W - 1, i + 5 * W)]) * 0.25;
    o2[j] = clamp(0.5 + (a[i] - av) * 1.6 + (a[i] - 0.5) * 0.5) * 255; o2[j + 1] = G2[j]; o2[j + 2] = 0; o2[j + 3] = 255;
  }
  const dt = (d, w) => { const x = new THREE.DataTexture(d, w, w, THREE.RGBAFormat); x.generateMipmaps = true; x.minFilter = THREE.LinearMipmapLinearFilter; x.magFilter = THREE.LinearFilter; x.anisotropy = 8; x.needsUpdate = true; return x; };
  // detail: xy = hammered/scratched gradient, z = roughness breakup, w = grime;  chain: xy gradient, z height
  const M = 256, nz = (sd) => { const q = rng(sd), g0 = new Float32Array(4096).map(() => q()); return (x, y, f) => { x *= f; y *= f; const xi = Math.floor(x), yi = Math.floor(y); let u = x - xi, v = y - yi; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const s = (i, j) => g0[(((i % f) + f) % f) * 64 % 4096 + (((j % f) + f) % f)]; return lerp(lerp(s(xi, yi), s(xi + 1, yi), u), lerp(s(xi, yi + 1), s(xi + 1, yi + 1), u), v); }; };
  const n1 = nz(5), n2 = nz(9), hh = new Float32Array(M * M), ch = new Float32Array(M * M);
  for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) { const u = x / M, v = y / M; hh[y * M + x] = n1(u, v, 8) * 0.5 + n1(u, v, 21) * 0.22 + n2(u, v, 60) * 0.12; }
  const sr = rng(4); for (let k = 0; k < 150; k++) { let x = sr() * M, y = sr() * M; const an = sr() * TAU, l = 12 + sr() * 60, d = 0.03 + sr() * 0.07; for (let i = 0; i < l; i++) { x += cos(an); y += sin(an); hh[((y | 0) % M + M) % M * M + ((x | 0) % M + M) % M] -= d; } }
  for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) { // 4x4 mail rings, alternating rows
    let best = 0; const u = x / M * 4, v = y / M * 8; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const r = Math.floor(v) + j, ox = (r & 1) * 0.5, cx = Math.floor(u - ox) + i + 0.5 + ox, dx = u - cx, dy = (v - r - 0.5) * 0.5, d = Math.hypot(dx, dy * 1.05), q = 1 - pow((d - 0.4) / 0.13, 2); if (q > 0) best = max(best, sqrt(q) * (0.75 + 0.25 * sin(Math.atan2(dy, dx) + (r & 1 ? PI : 0)))); } ch[y * M + x] = best; }
  const d1 = new Uint8Array(M * M * 4), d2 = new Uint8Array(M * M * 4);
  for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) { const i = y * M + x, j = i * 4, r = y * M + (x + 1) % M, u = (y + 1) % M * M + x; d1[j] = clamp((hh[i] - hh[r]) * 6 * 0.5 + 0.5) * 255; d1[j + 1] = clamp((hh[i] - hh[u]) * 6 * 0.5 + 0.5) * 255; d1[j + 2] = n2(x / M, y / M, 13) * 160 + n1(x / M, y / M, 40) * 95; d1[j + 3] = (n1(x / M, y / M, 5) * 0.6 + n2(x / M, y / M, 17) * 0.4) * 255; d2[j] = clamp((ch[i] - ch[r]) * 1.6 + 0.5) * 255; d2[j + 1] = clamp((ch[i] - ch[u]) * 1.6 + 0.5) * 255; d2[j + 2] = ch[i] * 255; d2[j + 3] = 255; }
  const rep = (x) => { x.wrapS = x.wrapT = THREE.RepeatWrapping; return x; };
  return { a1: dt(o1, W), a2: dt(o2, W), detail: rep(dt(d1, M)), chain: rep(dt(d2, M)) };
}

function buildCapeTex() {
  const W = 512, H = 768, mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c.getContext('2d'); };
  const al = mk(), em = mk(), r = rng(31); al.fillStyle = '#000'; al.fillRect(0, 0, W, H); em.fillStyle = '#000'; em.fillRect(0, 0, W, H);
  // ragged outline (canvas y = 0 at shoulder)
  const edge = []; const nb = 34; for (let i = 0; i <= nb; i++) { const u = i / nb, tooth = i % 2 ? 0.86 + r() * 0.13 : 0.985 - r() * 0.16; edge.push([10 + u * (W - 20), H * clamp(tooth - 0.05 * abs(u - 0.5), 0, 0.992)]); }
  const side = (x, dir) => { const a = []; for (let i = 0; i <= 26; i++) { const v = i / 26; a.push([x + dir * (4 + r() * 6 + (v > 0.55 && r() < 0.35 ? 10 + r() * 26 : 0)), v * edge[0][1]]); } return a; };
  const L = side(0, 1), Rr = side(W, -1).reverse(), out = [...L, ...edge.slice(1, -1), ...Rr];
  const path = (x) => { x.beginPath(); out.forEach((p, i) => (i ? x.lineTo(...p) : x.moveTo(...p))); };
  path(al); al.fillStyle = '#fff'; al.closePath(); al.fill();
  al.fillStyle = '#000'; for (let i = 0; i < 13; i++) { const x = 40 + r() * (W - 80), y = H * (0.6 + r() * 0.33), l = 14 + r() * 60, w = 2 + r() * 6; al.beginPath(); al.moveTo(x, y); al.quadraticCurveTo(x + w, y + l / 2, x + r() * 6, y + l); al.quadraticCurveTo(x - w, y + l / 2, x, y); al.fill(); }
  const gl = (p, w, a) => { em.lineJoin = 'round'; for (const [k, b] of [[5, 0.12], [2.4, 0.25], [1, 1]]) { p(em); em.lineWidth = w * k; em.strokeStyle = `rgba(255,255,255,${a * b})`; em.stroke(); } };
  gl(path, 5, 1);
  // sigil: rising star over wings, plus inner border
  const c = W / 2, y0 = H * 0.36; em.lineCap = 'round';
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) gl((x) => { x.beginPath(); x.moveTo(c + s * 14, y0 + 40 + i * 20); x.bezierCurveTo(c + s * 70, y0 + 40 + i * 14, c + s * (150 - i * 18), y0 - 20 + i * 24, c + s * (160 - i * 22), y0 - 78 + i * 34); }, 3, 0.65 - i * 0.07);
  gl((x) => { x.beginPath(); for (let i = 0; i <= 8; i++) { const a = i / 8 * TAU - PI / 2, q = i % 2 ? 11 : 46; const X = c + cos(a) * q * 0.7, Y = y0 - 18 + sin(a) * q * 1.3; i ? x.lineTo(X, Y) : x.moveTo(X, Y); } }, 3, 0.9);
  gl((x) => { x.beginPath(); x.moveTo(c, y0 + 52); x.lineTo(c, y0 + 180); }, 3, 0.55);
  gl((x) => { x.beginPath(); x.moveTo(44, 0); x.bezierCurveTo(34, H * 0.4, 60, H * 0.6, 48, H * 0.72); x.moveTo(W - 44, 0); x.bezierCurveTo(W - 34, H * 0.4, W - 60, H * 0.6, W - 48, H * 0.72); }, 2.4, 0.4);
  const A = al.getImageData(0, 0, W, H).data, E = em.getImageData(0, 0, W, H).data, o = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const s = (y * W + x) * 4, d = ((H - 1 - y) * W + x) * 4, wv = ((x >> 1) + (y >> 1)) & 1; o[d] = E[s]; o[d + 1] = A[s]; o[d + 2] = 120 + wv * 40 + r() * 60; o[d + 3] = 255; }
  const t = new THREE.DataTexture(o, W, H, THREE.RGBAFormat); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}

/* ----------------------------------------------------------------- shader */
const GLSL_COMMON = `
uniform float uTime,uGlow,uFlash,uDissolve,uRainbow,uTier,uBoost; uniform vec3 uA,uB,uMetal,uTrim,uCloth;
vec3 lwHue(float h){ return clamp(abs(mod(h*6.+vec3(0.,4.,2.),6.)-3.)-1.,0.,1.); }
vec3 lwEnergy(float f){ vec3 c=mix(uA,uB,.5+.5*sin(f*5.-uTime*1.1)); return mix(c, mix(vec3(.25),vec3(1.),lwHue(fract(f*.75-uTime*.13))), uRainbow); }
float lwPulse(float f){ float w=fract(f*.95-uTime*.6), w2=fract(f*.95-uTime*.6+.12); return .5+1.5*smoothstep(0.,.04,w)*exp(-(1.-w)*6.)+.5*exp(-(1.-w2)*14.); }
float lwH(vec3 p){ return fract(sin(dot(p,vec3(12.99,78.23,37.72)))*43758.55); }
float lwN(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(lwH(i),lwH(i+vec3(1,0,0)),f.x),mix(lwH(i+vec3(0,1,0)),lwH(i+vec3(1,1,0)),f.x),f.y),mix(mix(lwH(i+vec3(0,0,1)),lwH(i+vec3(1,0,1)),f.x),mix(lwH(i+vec3(0,1,1)),lwH(i+vec3(1,1,1)),f.x),f.y),f.z); }
`;
const DISSOLVE = `float lwD=1.; if(uDissolve>0.){ lwD=lwN(vBind*34.)*.6+lwN(vBind*9.)*.4+(1.-uDissolve)*1.2-1.06+ (vBind.y*.12); if(lwD<0.) discard; }`;

function armorMaterial(U, T) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.4, side: THREE.DoubleSide, envMapIntensity: 1.15 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, { tA1: { value: T.a1 }, tA2: { value: T.a2 }, tDet: { value: T.detail }, tChain: { value: T.chain } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
attribute vec4 aM; attribute vec4 aN; varying vec4 vM,vN2; varying vec3 vBind,vBN; varying vec2 vAt; varying mat3 vB2V;`)
      .replace('#include <skinnormal_vertex>', `#include <skinnormal_vertex>
vM=aM; vN2=aN; vBind=position; vBN=normal; vAt=uv;
#ifdef USE_SKINNING
vB2V=normalMatrix*mat3(skinMatrix);
#else
vB2V=normalMatrix;
#endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
${GLSL_COMMON}
uniform sampler2D tA1,tA2,tDet,tChain; varying vec4 vM,vN2; varying vec3 vBind,vBN; varying vec2 vAt; varying mat3 vB2V;`)
      .replace('#include <color_fragment>', `${DISSOLVE}
float cl=clamp(vM.z,0.,1.), solid=clamp(vM.w,0.,1.);
vec4 a1=texture2D(tA1,vAt), a2=texture2D(tA2,vAt), chn=texture2D(tChain,vAt);
a1=mix(a1,vec4(.5,.5,0.,0.),cl); a2=mix(a2,vec4(.5,0.,0.,0.),cl);
vec3 bw=pow(abs(normalize(vBN)),vec3(5.)); bw/=bw.x+bw.y+bw.z; vec3 bp=vBind*5.5;
vec4 dX=texture2D(tDet,bp.zy), dY=texture2D(tDet,bp.xz), dZ=texture2D(tDet,bp.xy);
vec4 det=dX*bw.x+dY*bw.y+dZ*bw.z;
float trim=max(vM.y,a1.a*(1.-cl)*(1.-solid)), plate=vM.x*(1.-trim);
vec3 steel=vec3(.5,.52,.55);
vec3 alb=uMetal*plate+uTrim*trim+uCloth*cl+steel*max(0.,1.-plate-trim-cl-solid);
float cav=smoothstep(.18,.5,a2.r), wear=smoothstep(.6,.78,a2.r+(det.a-.5)*.35);
alb*=mix(.2,1.,cav); alb=mix(alb,mix(alb*1.9,steel,.35),wear*.55*(1.-cl)*(1.-trim));
alb*=mix(.72,1.22,det.a); alb=mix(alb,alb*vec3(1.1,.86,.7),smoothstep(.62,.85,det.b)*.45*(1.-cl));
vec3 mail=vec3(.34,.36,.39)*mix(.12,1.,chn.b); float isMail=step(1.5,vM.z); alb=mix(alb,mail,isMail);
alb*=vN2.y; alb*=1.-solid*.9;
diffuseColor.rgb=alb;`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor=clamp(vN2.x+(det.b-.5)*.3*(1.-cl)+(1.-cav)*.3-wear*.1-trim*.06,.13,1.); roughnessFactor=mix(roughnessFactor,.42,isMail);`)
      .replace('#include <metalnessmap_fragment>', `float metalnessFactor=mix(1.,isMail*.9,cl)*mix(.55,1.,cav);`)
      .replace('#include <normal_fragment_maps>', `
{ vec3 gB=vec3(0.); vec2 q=dX.xy*2.-1.; gB+=vec3(0.,q.y,q.x)*bw.x; q=dY.xy*2.-1.; gB+=vec3(q.x,0.,q.y)*bw.y; q=dZ.xy*2.-1.; gB+=vec3(q.x,q.y,0.)*bw.z;
  vec3 q0=dFdx(-vViewPosition),q1=dFdy(-vViewPosition); vec2 st0=dFdx(vAt),st1=dFdy(vAt); vec3 NN=normal;
  vec3 q1p=cross(q1,NN),q0p=cross(NN,q0); vec3 Tn=q1p*st0.x+q0p*st1.x, Bn=q1p*st0.y+q0p*st1.y; float dd=max(dot(Tn,Tn),dot(Bn,Bn)); float sc=dd==0.?0.:inversesqrt(dd);
  vec2 mN=mix(a1.xy*2.-1.,chn.xy*2.-1.,isMail);
  if(cl>.5&&isMail<.5) mN=vec2(0.);
  normal=normalize(NN+(Tn*mN.x+Bn*mN.y)*sc*1.15+(vB2V*gB)*(.17+cl*.2)*(1.-solid)); }`)
      .replace('#include <emissivemap_fragment>', `
{ float f=vN2.z; vec3 ec=lwEnergy(f); float g=a1.b+a2.g*smoothstep(.5,3.,uTier)*.85; g*=mix(1.,solid,step(.01,solid)); g=max(g*vN2.w,0.);
  float pu=lwPulse(f); vec3 hot=mix(ec,vec3(1.),.22*g*clamp(pu-.4,0.,1.)*(1.-uRainbow*.6));
  vec3 e=hot*g*(1.05+1.05*pu)*uGlow*(1.+uBoost);
  float nv=clamp(dot(normalize(vViewPosition),normalize(vNormal)*(gl_FrontFacing?1.:-1.)),0.,1.);
  e*=mix(1.,.45+.8*pow(clamp(dot(normal,normalize(vec3(.25,.55,.8))),0.,1.),3.),solid*step(.5,vAt.y*4.-3.)); float fr=pow(1.-nv,3.6); e+=ec*fr*(.3+.3*uBoost)*uGlow*(1.-solid)*vN2.y;
  // faint spill of light from each channel onto the surrounding metal
  float halo=textureLod(tA1,vAt,4.5).b*(1.-cl); e+=ec*halo*.1*uGlow*(1.-solid);
  e+=vec3(1.,.85,.8)*uFlash*(.25+.9*fr); if(uDissolve>0.) e+=ec*1.7*smoothstep(.035,0.,lwD);
  totalEmissiveRadiance+=e; }`);
  };
  m.customProgramCacheKey = () => 'lumen-armor'; return m;
}

function capeMaterial(U, tex) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0, roughness: 0.86, side: THREE.DoubleSide, alphaMap: tex, alphaTest: 0.5 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBind; varying vec2 vC;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvC=uv; vBind=vec3((uv.x-.5)*.9,1.45-(1.-uv.y)*1.15,-.2);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${GLSL_COMMON}\nvarying vec3 vBind; varying vec2 vC;`)
      .replace('#include <color_fragment>', `${DISSOLVE}\nvec4 ct=texture2D(alphaMap,vC); float dn=1.-vC.y; float wo=lwN(vec3(vC*vec2(5.,7.),1.))*.6+lwN(vec3(vC*22.,2.))*.4;
diffuseColor.rgb=uCloth*mix(.75,1.5,ct.b)*mix(.7,1.25,wo)*mix(1.,.55,dn*dn);`)
      .replace('#include <emissivemap_fragment>', `{ vec3 ec=lwEnergy(.35+dn*1.1); float pu=lwPulse(.35+dn*1.1); float g=ct.r; float nv=abs(dot(normalize(vViewPosition),normal));
vec3 e=ec*(g*(.3+.85*pu)*mix(.75,1.35,dn)+ smoothstep(.55,1.,dn)*.035 + pow(1.-nv,4.)*.10)*uGlow*(1.+uBoost*.6); e+=vec3(1.,.8,.75)*uFlash*.2; if(uDissolve>0.) e+=ec*1.7*smoothstep(.035,0.,lwD); totalEmissiveRadiance+=e; }`);
  };
  m.customProgramCacheKey = () => 'lumen-cape'; return m;
}

/* --------------------------------------------------------------- skeleton */
const SH = [0.198, 1.395, -0.012], UA = 0.285, FA = 0.255, TH = 0.43, SHN = 0.42;
const BONES = { // name: [parent, x, y, z] bind-space (arms hanging)
  body: [null, 0, 0, 0], hips: ['body', 0, 0.96, 0], spine: ['hips', 0, 1.06, 0], chest: ['spine', 0, 1.22, 0], neck: ['chest', 0, 1.47, -0.012], head: ['neck', 0, 1.555, 0],
  tabF: ['hips', 0, 0.95, 0.12], tabB: ['hips', 0, 0.95, -0.12],
};
for (const [q, s] of [['L', 1], ['R', -1]]) Object.assign(BONES, {
  ['clav' + q]: ['chest', s * 0.05, 1.42, 0], ['arm' + q]: ['clav' + q, s * SH[0], SH[1], SH[2]], ['paul' + q]: ['clav' + q, s * SH[0], SH[1], SH[2]],
  ['el' + q]: ['arm' + q, s * SH[0], SH[1] - UA, SH[2]], ['elm' + q]: ['arm' + q, s * SH[0], SH[1] - UA, SH[2]], ['tw' + q]: ['el' + q, s * SH[0], SH[1] - UA, SH[2]],
  ['hand' + q]: ['el' + q, s * SH[0], SH[1] - UA - FA, SH[2]], ['fa' + q]: ['hand' + q, s * SH[0], SH[1] - UA - FA - 0.088, SH[2]], ['fb' + q]: ['fa' + q, s * SH[0], SH[1] - UA - FA - 0.13, SH[2]],
  ['th' + q]: ['hips', s * 0.1, 0.92, 0], ['tas' + q]: ['hips', s * 0.12, 0.95, 0], ['kn' + q]: ['th' + q, s * 0.1, 0.49, 0], ['knm' + q]: ['th' + q, s * 0.1, 0.49, 0], ['ft' + q]: ['kn' + q, s * 0.1, 0.07, 0],
});
BONES.sword = ['handR', -SH[0] + 0.03, SH[1] - UA - FA - 0.066, SH[2] + 0.0];
const BN = Object.keys(BONES), BI = Object.fromEntries(BN.map((n, i) => [n, i]));
const CORE = [0, 1.325, 0.16];

/* --------------------------------------------------------------- modelling */
const plain0 = (o, m) => (o.cell === C.trim && m[1] < 0.5 ? [0.02, 0.02, 0.05, 0.05] : null);
class Kit {
  constructor() { this.list = []; }
  piece(o) { const p = { P: [], N: [], U: [], M: [], K: [], I: [], W: [], X: [], t0: o.t0 ?? 0, t1: o.t1 ?? 9 }; this.list.push(p); return p; }
  vert(p, o, x, y, z, nx, ny, nz, u, v, m, rough) {
    const b = typeof o.bone === 'string' ? BONES[o.bone] : null;
    if (b) { x += b[1]; y += b[2]; z += b[3]; p.I.push(BI[o.bone], 0, 0, 0); p.W.push(1, 0, 0, 0); }
    else { const w = o.bone(x, y, z); let s = 0; const I = [0, 0, 0, 0], W = [0, 0, 0, 0]; w.slice(0, 4).forEach((q, i) => { I[i] = BI[q[0]]; W[i] = q[1]; s += q[1]; }); p.I.push(...I); p.W.push(...W.map((q) => q / s)); }
    p.P.push(x, y, z); p.N.push(nx, ny, nz); p.U.push(u, v); p.M.push(...m);
    const fl = o.flow != null ? o.flow + (o.flowZ || 0) * (z - BONES.sword[3]) : Math.hypot(x - CORE[0], y - CORE[1], z - CORE[2]);
    p.K.push(rough, o.ao ?? 1, fl, o.glow ?? 1); return p.P.length / 3 - 1;
  }
  // parametric plate P(u,v)->[x,y,z] in bone space. c: a point inside, so normals face out.
  shell(o, P) {
    const nu = Math.round((o.nu ?? 14) * (o.nu > 10 ? 0.84 : 0.9)), nv = max(1, Math.round((o.nv ?? 8) * (o.nv > 5 ? 0.8 : 1))), c = o.c ?? [0, 0, 0], closed = !!o.closed, m = o.m ?? [1, 0, 0, 0], rough = o.rough ?? 0.36, uvr = plain0(o, m) ?? o.uv ?? [0, 0, 1, 1], plain = o.cell === C.trim && m[1] < 0.5, ci = plain ? C.solid : o.cell ?? C.lame, p = this.piece(o), e = 0.004;
    const uvf = o.metric ? (u, v) => [u * o.metric[0], v * o.metric[1]] : (u, v) => { u = uvr[0] + u * (uvr[2] - uvr[0]); v = uvr[1] + v * (uvr[3] - uvr[1]); return [((ci % N) + PAD + u * (1 - 2 * PAD)) / N, ((ci / N | 0) + PAD + v * (1 - 2 * PAD)) / N]; };
    const nrm = (u, v) => { const u0 = closed ? u - e : max(0, u - e), u1 = closed ? u + e : min(1, u + e), v0 = max(0, v - e), v1 = min(1, v + e); let a = P(u0, v), b = P(u1, v), d = P(u, v0), f = P(u, v1); if (Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) < 1e-6) { const w = v > 0.5 ? v - 0.02 : v + 0.02; a = P(u0, w); b = P(u1, w); } const t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], s = [f[0] - d[0], f[1] - d[1], f[2] - d[2]]; const n = [t[1] * s[2] - t[2] * s[1], t[2] * s[0] - t[0] * s[2], t[0] * s[1] - t[1] * s[0]], l = Math.hypot(...n) || 1; return [n[0] / l, n[1] / l, n[2] / l]; };
    let vote = 0; for (const u of [0.2, 0.5, 0.8]) for (const v of [0.2, 0.5, 0.8]) { const q = P(u, v), n = nrm(u, v), cc = typeof c === 'function' ? c(u, v) : c; vote += sign((q[0] - cc[0]) * n[0] + (q[1] - cc[1]) * n[1] + (q[2] - cc[2]) * n[2]); }
    const sg = vote >= 0 ? 1 : -1, G = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv, q = P(u, v), n = nrm(u, v).map((k) => k * sg); G.push([q, n]); this.vert(p, o, ...q, ...n, ...uvf(u, v), m, rough); }
    const w = nu + 1; for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * w + i, b = a + 1, d = a + w, f = d + 1; sg > 0 ? p.X.push(a, b, f, a, f, d) : p.X.push(a, f, b, a, d, f); }
    if (closed || o.open) return this;
    // perimeter: folded edge plus a rolled bead that catches the light
    const ring = []; for (let i = 0; i < nu; i++) ring.push([i, 0]); for (let j = 0; j < nv; j++) ring.push([nu, j]); for (let i = nu; i > 0; i--) ring.push([i, nv]); for (let j = nv; j > 0; j--) ring.push([0, j]);
    const L = ring.length, Q = ring.map(([i, j]) => G[j * w + i]), th = o.th ?? 0.007, rb = (o.bead ?? 0.0032) * 0.72, es = [];
    for (let k = 0; k < L; k++) { const a = Q[(k + L - 1) % L][0], b = Q[(k + 1) % L][0], n = Q[k][1], t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; let x = [t[1] * n[2] - t[2] * n[1], t[2] * n[0] - t[0] * n[2], t[0] * n[1] - t[1] * n[0]]; const l = (Math.hypot(...x) || 1) * sg; es.push(x.map((q) => q / l)); }
    const s0 = p.P.length / 3; if (!rb) for (let k = 0; k <= L; k++) { const [q, n] = Q[k % L], x = es[k % L], uv = uvf(0.5, 0.01); this.vert(p, o, ...q, ...x, ...uv, m, rough); this.vert(p, o, q[0] - n[0] * th, q[1] - n[1] * th, q[2] - n[2] * th, ...x, ...uv, m, rough); }
    if (!rb) for (let k = 0; k < L; k++) { const a = s0 + k * 2; sg > 0 ? p.X.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) : p.X.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    if (rb > 0) { const ns = 4, b0 = p.P.length / 3, mt = o.beadM ?? [0, 1, 0, 0], uv = [((C.trim % N) + 0.5) / N, ((C.trim / N | 0) + 0.5) / N];
      for (let k = 0; k <= L; k++) { const [q, n] = Q[k % L], x = es[k % L]; for (let i = 0; i < ns; i++) { const a = i / ns * TAU, cx = cos(a), sx = sin(a), d = [n[0] * cx + x[0] * sx, n[1] * cx + x[1] * sx, n[2] * cx + x[2] * sx]; this.vert(p, o, q[0] + d[0] * rb, q[1] + d[1] * rb, q[2] + d[2] * rb, ...d, uv[0], uv[1], mt, 0.36); } }
      for (let k = 0; k < L; k++) for (let i = 0; i < ns; i++) { const a = b0 + k * ns + i, b = b0 + k * ns + (i + 1) % ns, d = a + ns, f = b + ns; sg > 0 ? p.X.push(a, b, f, a, f, d) : p.X.push(a, f, b, a, d, f); } }
    return this;
  }
  // closed loft: C(v)->centre, r(v,a)->radius offsets along two axes
  tube(o, P) { return this.shell({ nu: 12, nv: 8, closed: true, ...o }, P); }
  ball(o, c, r, s = 0) { return this.tube({ nu: 12, nv: 7, c, ...o }, (u, v) => { const a = u * TAU, b = (v - 0.5) * PI * 0.998; return [c[0] + r[0] * cos(b) * sin(a), c[1] + r[1] * sin(b), c[2] + r[2] * cos(b) * cos(a)]; }); }
  ringT(o, c, ax, R, r) { // torus around axis ax (unit), centre c
    const t = abs(ax[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], x = V(...ax).cross(V(...t)).normalize(), y = V(...ax).cross(x), z = V(...ax);
    const p = this.piece(o), nu = Math.round((o.nu ?? 24) * 0.8), nv = 5, uv = [((C.trim % N) + 0.5) / N, ((C.trim / N | 0) + 0.5) / N], m = o.m ?? [0, 1, 0, 0];
    for (let i = 0; i <= nu; i++) for (let j = 0; j < nv; j++) { const a = i / nu * TAU, b = j / nv * TAU, d = x.clone().multiplyScalar(cos(a)).addScaledVector(y, sin(a)), n = d.clone().multiplyScalar(cos(b)).addScaledVector(z, sin(b)); this.vert(p, o, c[0] + d.x * R + n.x * r, c[1] + d.y * R + n.y * r, c[2] + d.z * R + n.z * r, n.x, n.y, n.z, ...uv, m, 0.26); }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * nv + j, b = i * nv + (j + 1) % nv, d = a + nv, f = b + nv; p.X.push(a, d, b, b, d, f); } return this;
  }
  // curved tapered feather/spike; w = half width along `side`, t = half thickness
  feather(o, p0, dir, side, len, w, t, bend = [0, 0, 0], sharp = 0.75) {
    const d = V(...dir).normalize(), s = V(...side).addScaledVector(d, -V(...side).dot(d)).normalize(), n = d.clone().cross(s), b = V(...bend);
    const cen = (v) => [p0[0] + d.x * len * v + b.x * v * v, p0[1] + d.y * len * v + b.y * v * v, p0[2] + d.z * len * v + b.z * v * v];
    return this.tube({ nu: 8, nv: 7, cell: C.trim, m: [1, 0, 0, 0], rough: 0.3, ...o, c: (u, v) => cen(v) }, (u, v) => { const a = u * TAU, k = pow(1 - v * 0.985, sharp) * (0.72 + 0.6 * sin(min(1, v * 1.7) * PI * 0.62)), ca = cos(a), sa = sin(a), q = cen(v), W = w * k * sign(ca) * pow(abs(ca), 0.9), T = t * k * sign(sa) * pow(abs(sa), 1.5); return [q[0] + s.x * W + n.x * T, q[1] + s.y * W + n.y * T, q[2] + s.z * W + n.z * T]; });
  }
  gem(o, c, ax, R, h, seg = 6) { // faceted glowing cut stone
    const z = V(...ax).normalize(), x = z.clone().cross(abs(z.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0)).normalize(), y = z.clone().cross(x), p = this.piece(o), Cc = V(...c), uv = [((C.solid % N) + 0.3) / N, ((C.solid / N | 0) + 0.75) / N], sx = o.sx ?? 1, sy = o.sy ?? 1;
    const P = (a, r, k) => Cc.clone().addScaledVector(x, cos(a) * r * R * sx).addScaledVector(y, sin(a) * r * R * sy).addScaledVector(z, k * h);
    const tri = (a, b, d) => { const n = b.clone().sub(a).cross(d.clone().sub(a)).normalize(); if (n.dot(a.clone().add(b).add(d).divideScalar(3).sub(Cc)) < 0) { [b, d] = [d, b]; n.negate(); } const i = [a, b, d].map((q) => this.vert(p, o, q.x, q.y, q.z, n.x, n.y, n.z, ...uv, [0, 0, 0, 1], 0.12)); p.X.push(...i); };
    for (let i = 0; i < seg; i++) { const a = i / seg * TAU, b = (i + 1) / seg * TAU, A = P(a, 1, 0), B = P(b, 1, 0), E = P(a, 0.58, 1), F = P(b, 0.58, 1); tri(A, B, F); tri(A, F, E); tri(E, F, P(0, 0, o.tip ?? 1.08)); if (o.dbl) { const Z = P(0, 0, -o.dbl); tri(A, B, Z); } } return this;
  }
  build(tier) {
    const L = this.list.filter((p) => tier >= p.t0 && tier <= p.t1), nv = L.reduce((s, p) => s + p.P.length / 3, 0), ni = L.reduce((s, p) => s + p.X.length, 0), g = new THREE.BufferGeometry();
    const F = (k, n, T = Float32Array) => { const a = new T(nv * n); let o = 0; for (const p of L) { a.set(p[k], o); o += p[k].length; } return new THREE.BufferAttribute(a, n); };
    g.setAttribute('position', F('P', 3)); g.setAttribute('normal', F('N', 3)); g.setAttribute('uv', F('U', 2)); g.setAttribute('aM', F('M', 4)); g.setAttribute('aN', F('K', 4)); g.setAttribute('skinIndex', F('I', 4, Uint16Array)); g.setAttribute('skinWeight', F('W', 4));
    const X = new Uint32Array(ni); let o = 0, b = 0; for (const p of L) { for (const i of p.X) X[o++] = i + b; b += p.P.length / 3; } g.setIndex(new THREE.BufferAttribute(X, 1)); g.boundingSphere = new THREE.Sphere(V(0, 1, 0), 2.5); return g;
  }
}
// smooth interpolation over rows [key, a, b, ...]
const tab = (T) => (k) => { let i = 0; while (i < T.length - 2 && k > T[i + 1][0]) i++; const a = T[max(0, i - 1)], b = T[i], c = T[i + 1], d = T[min(T.length - 1, i + 2)], t = clamp((k - b[0]) / (c[0] - b[0])), t2 = t * t, t3 = t2 * t, h = c[0] - b[0], r = []; for (let j = 1; j < b.length; j++) { const m0 = i ? (c[j] - a[j]) / (c[0] - a[0]) * h : c[j] - b[j], m1 = i < T.length - 2 ? (d[j] - b[j]) / (d[0] - b[0]) * h : c[j] - b[j]; r.push((2 * t3 - 3 * t2 + 1) * b[j] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * c[j] + (t3 - t2) * m1); } return r; };
const sel = (a, hw, df, db, n = 2.3) => { const s = sin(a), c = cos(a), e = 2 / n; return [hw * sign(s) * pow(abs(s), e), (c > 0 ? df : db) * sign(c) * pow(abs(c), e)]; };

function modelBody() {
  const K = new Kit(), mail = [0, 0, 2, 0], cloth = [0, 0, 1, 0], trim = [0, 1, 0, 0], dark = 0.55;
  // chest-local torso profile: y, half width, front depth, back depth
  const torso = tab([[-0.40, 0.150, 0.098, 0.1], [-0.33, 0.176, 0.118, 0.125], [-0.26, 0.176, 0.122, 0.125], [-0.18, 0.152, 0.112, 0.105], [-0.11, 0.147, 0.115, 0.102], [-0.04, 0.162, 0.130, 0.116], [0.03, 0.18, 0.145, 0.128], [0.09, 0.187, 0.150, 0.132], [0.14, 0.180, 0.140, 0.128], [0.18, 0.152, 0.114, 0.112], [0.215, 0.112, 0.088, 0.09], [0.25, 0.076, 0.072, 0.076], [0.33, 0.066, 0.07, 0.07]]);
  /* undersuit: mail torso, smooth weighted */
  const wT = (x, y) => { const k = [[0.93, 'hips'], [1.09, 'spine'], [1.25, 'chest'], [1.44, 'chest'], [1.5, 'neck'], [1.6, 'head']]; if (y <= k[0][0]) return [['hips', 1]]; for (let i = 0; i < k.length - 1; i++) if (y < k[i + 1][0]) { const t = smoothstep(k[i][0], k[i + 1][0], y); return [[k[i][1], 1 - t], [k[i + 1][1], t + 1e-5]]; } return [['head', 1]]; };
  K.tube({ bone: wT, nu: 26, nv: 26, m: mail, ao: dark, metric: [14, 22], c: (u, v) => [0, 0.82 + v * 0.74, 0] }, (u, v) => { const y = lerp(0.83, 1.56, v), [hw, df, db] = torso(y - 1.22), q = sel(u * TAU, hw - 0.018, df - 0.018, db - 0.014, 2.2); const k = y < 0.9 ? lerp(0.35, 1, sqrt(clamp((y - 0.83) / 0.07))) : 1; return [q[0] * k, y, q[1] * k]; });

  /* breastplate */
  const P1 = (off, y, a, pec = 1) => { const [hw, df, db] = torso(y); let [x, z] = sel(a, hw + off, df + off, db + off, 2.35); if (z > 0) z += pec * (0.017 * gau(abs(x) - 0.078, 0.055) * gau(y - 0.09, 0.05) + 0.012 * gau(x, 0.02) - 0.006 * gau(x, 0.05) * gau(y - 0.1, 0.05)); else z -= 0.010 * gau(abs(x) - 0.08, 0.05) * gau(y - 0.09, 0.07) - 0.008 * gau(x, 0.03); return [x, y, z]; };
  K.shell({ bone: 'chest', nu: 34, nv: 20, cell: C.breast, bead: 0.0042 }, (u, v) => { const s = u * 2 - 1, q = abs(s), a = s * 92 * D, y0 = -0.052 - 0.05 * pow(1 - q, 2.2), y1 = 0.182 + 0.035 * smoothstep(0, 0.42, q) - 0.165 * smoothstep(0.5, 1, q), y = lerp(y0, y1, v), k = 0.009 * pow(1 - v, 5) + 0.006 * pow(v, 8); return P1(0.006 + k, y, a); });
  K.shell({ bone: 'chest', nu: 28, nv: 14, cell: C.back, bead: 0.0038 }, (u, v) => { const s = u * 2 - 1, q = abs(s), a = PI + s * 86 * D, y0 = -0.06 - 0.03 * (1 - q), y1 = 0.205 + 0.01 * smoothstep(0, 0.4, q) - 0.18 * smoothstep(0.55, 1, q); return P1(0.004 + 0.007 * pow(1 - v, 5), lerp(y0, y1, v), a); });
  /* plackart + lower back (spine-weighted) */
  const wS = (x, y) => { const t = smoothstep(1.08, 1.2, y), h = 1 - smoothstep(1.0, 1.08, y); return [['spine', (1 - t) * (1 - h) + 1e-4], ['chest', t * 0.75], ['hips', h]]; };
  K.shell({ bone: wS, nu: 28, nv: 10, cell: C.abdo, c: [0, 1.1, 0], bead: 0.0034 }, (u, v) => { const s = u * 2 - 1, q = abs(s), y = lerp(1.035 - 0.02 * (1 - q), 1.165 + 0.055 * pow(1 - q, 1.5), v), p = P1(0.001 + 0.005 * pow(1 - v, 4), y - 1.22, s * 100 * D, 0); p[2] += 0.007 * gau(p[0], 0.02) - 0.004 * gau(abs(p[0]) - 0.05, 0.02) * gau(sin((y - 1.02) * 60), 0.5); return [p[0], y, p[2]]; });
  K.shell({ bone: wS, nu: 20, nv: 6, cell: C.abdo, c: [0, 1.1, 0], bead: 0.003 }, (u, v) => { const s = u * 2 - 1, y = lerp(1.03, 1.18, v), p = P1(-0.001, y - 1.22, PI + s * 84 * D); return [p[0], y, p[2]]; });
  /* gorget: two collar lames */
  for (const [i, y0, y1, r0, r1] of [[0, 0.186, 0.238, 0.126, 0.094], [1, 0.226, 0.29, 0.096, 0.089]]) {
    const o = { bone: i ? (x, y) => [['neck', 0.6], ['chest', 0.4]] : 'chest', closed: true, c: i ? [0, 1.48, 0] : [0, 0.22, 0] };
    const gp = (a, v, off = 0) => { const f = 0.5 + 0.5 * cos(a), r = lerp(r0, r1, pow(clamp(v), 0.7)) + 0.007 * pow(clamp(v), 6) + off, y = lerp(y0 - 0.022 * f * (1 - i), y1 + 0.006 - 0.016 * f, v); return [r * 0.98 * sin(a), y + (i ? 1.22 : 0), r * cos(a) + 0.004 * f]; };
    K.shell({ ...o, nu: 30, nv: 6, cell: C.lame }, (u, v) => gp(u * TAU, v));
    for (const e of [0, 1]) K.shell({ ...o, nu: 30, nv: 4, cell: C.trim, m: trim, rough: 0.34, c: (u, v) => gp(u * TAU, e) }, (u, v) => { const b = v * TAU, q = gp(u * TAU, e, 0.0032 * cos(b)); q[1] += 0.0032 * sin(b); return q; });
  }
  /* chest core */
  const cz = 0.171, cy = 0.098;
  K.ringT({ bone: 'chest', nu: 28 }, [0, cy, cz - 0.004], [0, 0.06, 1], 0.038, 0.0075); K.ringT({ bone: 'chest', nu: 24, m: [1, 0, 0, 0] }, [0, cy, cz + 0.001], [0, 0.06, 1], 0.029, 0.005);
  K.gem({ bone: 'chest', tip: 1.1, glow: 0.8, flow: 0 }, [0, cy, cz - 0.003], [0, 0.06, 1], 0.025, 0.012, 8);
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + PI / 8, dx = cos(a), dy = sin(a); K.feather({ bone: 'chest', m: trim, nu: 6, nv: 4 }, [dx * 0.04, cy + dy * 0.04, cz - 0.006 - abs(dx) * 0.004], [dx, dy, -0.22 - 0.2 * abs(dx)], [-dy, dx, 0], i % 2 ? 0.032 : 0.02, 0.0065, 0.0045); }

  /* helm */
  const HR = tab([[-0.085, 0.082], [-0.03, 0.092], [0.03, 0.099], [0.09, 0.102], [0.14, 0.096], [0.175, 0.08], [0.203, 0.058], [0.221, 0.035], [0.232, 0.004]]);
  const hx = (r) => r * 0.93, hz = (r, c) => r * (c > 0 ? 1.2 : 1.24);
  K.ball({ bone: 'head', nu: 14, nv: 8, m: cloth, ao: 0.12, cell: C.trim }, [0, 0.055, 0.002], [0.083, 0.13, 0.1]);
  K.shell({ bone: 'head', nu: 44, nv: 16, cell: C.skull, bead: 0.0036, c: [0, 0.06, 0] }, (u, v) => { const a = (u - 0.5) * TAU * 0.99999, q = abs(a) / D, b = 0.106 - 0.013 * gau(a, 0.2) + 0.008 * gau(abs(a) - 0.75, 0.3) - 0.172 * smoothstep(82, 135, q), y = lerp(b, 0.232, 1 - pow(1 - v, 1.5)), r = HR(y)[0] + 0.007 * pow(1 - v, 7) + 0.010 * smoothstep(75, 30, q) * pow(1 - v, 5) + 0.005 * gau(v - 0.42, 0.06); const x = hx(r) * sin(a), z = hz(r, cos(a)) * cos(a), rd = 0.006 * gau(x, 0.012) * smoothstep(0, 0.2, v); const f = 1 + rd / max(0.03, r); return [x, y + rd * v, z * f]; });
  K.shell({ bone: 'head', nu: 36, nv: 14, cell: C.face, bead: 0.0034, c: [0, 0, 0] }, (u, v) => { const s = u * 2 - 1, q = abs(s), a = s * 104 * D, y0 = -0.092 + 0.036 * smoothstep(0.05, 0.75, q) - 0.006 * (1 - q), y1 = 0.076 - 0.016 * gau(q - 0.3, 0.2) + 0.012 * gau(q, 0.08) + 0.07 * smoothstep(0.58, 0.78, q), y = lerp(y0, y1, v), r = HR(y)[0] + 0.007; const c = cos(a); const x = hx(r) * sin(a), z = hz(r, c) * c; const k = gau(x, 0.03) * 0.02 * (0.55 + 0.45 * sin(clamp(v) * PI)) + gau(x, 0.009) * 0.004 - 0.012 * gau(abs(x) - 0.055, 0.02) * gau(v - 0.35, 0.3); return [x * (1 - 0.06 * (1 - v)), y, z + k]; });
  K.shell({ bone: 'head', nu: 18, nv: 3, m: [0, 0, 0, 1], cell: C.solid, uv: [0.04, 0.08, 0.96, 0.44], bead: 0, open: 1, glow: 1.15, flow: 0.12 }, (u, v) => { const a = (u * 2 - 1) * 62 * D, y = lerp(0.052, 0.104, v), r = 0.096; return [hx(r) * sin(a), y, hz(r, 1) * cos(a)]; });
  for (const s of [1, -1]) { K.ringT({ bone: 'head', nu: 18 }, [s * 0.099, 0.075, 0.012], [1, 0, 0], 0.0165, 0.0038); K.gem({ bone: 'head', flow: 0.2, glow: 0.75 }, [s * 0.097, 0.075, 0.012], [s, 0, 0], 0.012, 0.007); K.feather({ bone: 'head', m: trim, nu: 6, nv: 4 }, [s * 0.099, 0.078, 0.0], [0, 0.35, -1], [0, 1, 0], 0.05, 0.007, 0.003); }
  // crest: a swept fan of blades along the crown
  const crest = (o, n, h, w) => { for (let i = 0; i < n; i++) { const q = i / (n - 1), a = lerp(62, -52, q) * D, r = 0.123, z = sin(a) * r, y = 0.12 + cos(a) * r * 0.99, hh = h * (0.5 + 0.8 * sin(min(1, 0.22 + q * 0.75) * PI)); K.feather({ bone: 'head', nu: 8, nv: 6, rough: 0.28, ...o }, [0, y - 0.008, z], [0, 0.5 + 0.35 * cos(a), -0.75 + 0.35 * sin(a)], [0, 0.5, 1], hh, w, 0.0065, [0, -hh * 0.14, -hh * 0.42]); } };
  crest({ t0: 0, t1: 0, m: [1, 0, 0, 0] }, 9, 0.074, 0.017); crest({ t0: 1, t1: 2 }, 10, 0.1, 0.019); crest({ t0: 3 }, 11, 0.135, 0.021);
  const crestGlow = (o, n, h) => { for (let i = 0; i < n; i++) { const q = (i + 0.5) / n, a = lerp(58, -50, q) * D, r = 0.126, hh = h * (0.5 + 0.8 * sin(min(1, 0.22 + q * 0.75) * PI)); K.feather({ bone: 'head', nu: 5, nv: 5, m: [0, 0, 0, 1], cell: C.solid, uv: [0.1, 0.6, 0.3, 0.9], glow: 0.55, flow: 0.25 + q * 0.3, ...o }, [0, 0.12 + cos(a) * r - 0.004, sin(a) * r], [0, 0.5 + 0.35 * cos(a), -0.75 + 0.35 * sin(a)], [0, 0.5, 1], hh, 0.0045, 0.003, [0, -hh * 0.14, -hh * 0.42]); } };
  crestGlow({ t1: 0 }, 8, 0.066); crestGlow({ t0: 1, t1: 2 }, 9, 0.096); crestGlow({ t0: 3 }, 10, 0.138);
  for (const s of [1, -1]) { for (let i = 0; i < 2; i++) K.feather({ bone: 'head', t1: 2, m: i ? [1, 0, 0, 0] : trim }, [s * 0.098, 0.086 + i * 0.014, -0.004], [s * 0.16, 0.42 + i * 0.35, -1], [0, 1, 0.3], 0.085 + i * 0.014, 0.012, 0.004, [s * 0.01, 0.03, 0]);
    for (let i = 0; i < 4; i++) K.feather({ bone: 'head', t0: 3, m: i % 2 ? [1, 0, 0, 0] : trim }, [s * 0.1, 0.082 + i * 0.012, -0.008 - i * 0.004], [s * 0.28, 0.35 + i * 0.28, -1], [0, 1, 0.3], 0.13 + i * 0.022, 0.0125, 0.004, [s * 0.02, 0.05, 0]); }

  /* waist: belt, faulds, tassets, tabards */
  const waist = (y, a, off) => { const [hw, df, db] = torso(y - 1.22), q = sel(a, hw + off, df + off, db + off, 2.3); return [q[0], y, q[1]]; };
  K.tube({ bone: 'hips', nu: 30, nv: 4, m: cloth, rough: 0.5, ao: 0.38, cell: C.trim, c: [0, 0.06, 0] }, (u, v) => { const p = waist(lerp(1.0, 1.046, v), u * TAU, 0.013 + 0.005 * sin(v * PI)); return [p[0], p[1] - 0.96, p[2]]; });
  for (const y of [1.0, 1.046]) K.shell({ bone: 'hips', nu: 30, nv: 2, closed: true, cell: C.trim, m: trim, c: [0, y - 0.96, 0], rough: 0.3 }, (u, v) => { const p = waist(y, u * TAU, 0.015 + 0.004 * sin(v * PI)); return [p[0], y - 0.96 + (v - 0.5) * 0.008, p[2]]; });
  K.ringT({ bone: 'hips', nu: 20 }, [0, 0.063, 0.134], [0, 0, 1], 0.027, 0.006); K.gem({ bone: 'hips', glow: 0.7 }, [0, 0.063, 0.132], [0, 0, 1], 0.019, 0.01, 6);
  for (let i = 0; i < 3; i++) for (const f of [0, PI]) K.shell({ bone: 'hips', nu: 24, nv: 4, cell: C.lame, bead: 0.003, c: [0, 0, 0] }, (u, v) => { const s = u * 2 - 1, y = lerp(0.028 - i * 0.032 - 0.014 * (1 - abs(s)), 0.052 - i * 0.032, v), p = waist(y + 0.96, f + s * 91 * D, 0.012 + i * 0.008 + 0.008 * (1 - v)); return [p[0], y, p[2]]; });
  const tasP = (s, a0, a1, y0, y1, pt, r0, r1) => (u, v) => { const q = u * 2 - 1, a = lerp(a0, a1, u) * D, y = lerp(y0 - pt * (1 - pow(abs(q), 1.6)), y1, v), r = lerp(r1, r0, v) + 0.006 * (1 - q * q); return [s * ((0.105 + r * 0.42) * sin(a) - 0.045), y, 0.013 + (0.112 + r) * cos(a)]; };
  for (const [q, s] of [['L', 1], ['R', -1]]) {
    const b = 'tas' + q;
    K.shell({ bone: b, nu: 12, nv: 9, cell: C.tasset, bead: 0.0038, c: [0, -0.05, 0] }, tasP(s, 14, 64, -0.165, -0.005, 0.05, 0.026, 0.05));
    K.shell({ bone: b, nu: 12, nv: 9, cell: C.tasset, bead: 0.0038, c: [0, -0.05, 0] }, tasP(s, 58, 116, -0.14, -0.002, 0.05, 0.022, 0.045));
    K.shell({ bone: b, nu: 12, nv: 9, cell: C.tasset, bead: 0.0038, c: [0, -0.05, 0], t0: 1 }, tasP(s, 110, 158, -0.15, -0.005, 0.045, 0.024, 0.045));
    K.shell({ bone: b, nu: 12, nv: 7, cell: C.tasset, bead: 0.0038, c: [0, -0.2, 0], t0: 2 }, tasP(s, 18, 60, -0.27, -0.14, 0.05, 0.034, 0.055));
    K.shell({ bone: b, nu: 12, nv: 7, cell: C.tasset, bead: 0.0038, c: [0, -0.2, 0], t0: 2 }, tasP(s, 62, 112, -0.235, -0.12, 0.05, 0.03, 0.05));
  }
  for (const [b, f] of [['tabF', 1], ['tabB', -1]]) { const w = (x, y) => { const t = smoothstep(0.95, 0.84, y); return [['hips', 1 - t + 1e-5], [b, t]]; }; K.shell({ bone: w, nu: 10, nv: 12, m: cloth, rough: 0.85, ao: 1.1, c: [0, 0.7, 0], metric: [1, 1], bead: 0.0035, beadM: [0, 1, 0, 0] }, (u, v) => { const s = u * 2 - 1, y = lerp(0.50 - 0.07 * (1 - abs(s)) + 0.012 * sin(u * 19), 0.955, v); return [s * lerp(0.082, 0.06, v), y, f * (0.128 + 0.022 * sin(v * PI) - 0.02 * s * s + 0.007 * sin(u * 14 + v * 2) * (1 - v))]; });
    K.shell({ bone: w, nu: 4, nv: 10, m: [0, 0, 0, 1], glow: 0.6, cell: C.solid, uv: [0.1, 0.6, 0.3, 0.9], bead: 0, open: 1, c: [0, 0.7, 0] }, (u, v) => { const y = lerp(0.5, 0.86, v), vv = (y - 0.45) / 0.5; return [(u * 2 - 1) * 0.0035 * (1 + 2.5 * gau(v - 0.35, 0.05)), y, f * (0.1315 + 0.022 * sin(vv * PI) + 0.007 * sin(7 + vv * 2) * (1 - vv))]; }); }

  for (const [q, s] of [['L', 1], ['R', -1]]) {
    const arm = 'arm' + q, el = 'el' + q, tw = 'tw' + q, hand = 'hand' + q, X = s * SH[0], Y = SH[1], Z = SH[2];
    /* arm undersuit: continuous mail sleeve through the elbow */
    const wA = (x, y) => { const d = Y - y; if (d < 0.05) return [[arm, 0.75], ['clav' + q, 0.25]]; const t = smoothstep(UA - 0.05, UA + 0.05, d), k = smoothstep(UA + 0.06, UA + FA - 0.03, d); return [[arm, 1 - t + 1e-5], [el, t * (1 - k)], [tw, t * k]]; };
    const AR = tab([[-0.07, 0.004], [-0.055, 0.032], [-0.02, 0.055], [0.05, 0.057], [0.12, 0.054], [0.2, 0.047], [0.285, 0.043], [0.34, 0.047], [0.42, 0.04], [0.5, 0.031], [0.56, 0.028]]);
    K.tube({ bone: wA, nu: 14, nv: 26, m: mail, ao: dark, metric: [5, 18], c: (u, v) => [X, Y + 0.07 - v * 0.63, Z] }, (u, v) => { const d = lerp(-0.07, 0.56, v), r = AR(d)[0], a = u * TAU; return [X + r * sin(a), Y - d, Z + r * cos(a) * 1.05]; });
    /* pauldron: sculpted dome and descending lames */
    const pb = 'paul' + q, dome = (R, th0, th1, f, c = [0.0, -0.006, 0], fl = 0.012) => (u, v) => { const p = (u * 2 - 1), ph = p * f * D, t = lerp(th1, th0, v) * D, cp = pow(cos(ph), 0.8), k = 1 + fl / R[0] * pow(1 - v, 4) + 0.05 * gau(p, 0.12); return [s * (c[0] + R[0] * cos(t) * cp * k), c[1] + R[1] * sin(t) * cp * k, c[2] + R[2] * sin(ph) * k]; };
    K.shell({ bone: pb, nu: 22, nv: 14, cell: C.paul, bead: 0.0045, t1: 1 }, dome([0.11, 0.1, 0.12], 138, -8, 74));
    K.shell({ bone: pb, nu: 24, nv: 16, cell: C.paul, bead: 0.005, t0: 2 }, dome([0.128, 0.116, 0.136], 140, -8, 76, [0.002, -0.004, 0], 0.018));
    const wL = (k) => (x, y, z) => [[pb, 1 - k], [arm, k]];
    const lame = (i, big, t0, t1) => K.shell({ bone: wL([0.25, 0.55, 0.85][i]), nu: 18, nv: 5, cell: C.lame, bead: 0.0036, t0, t1, c: [X, Y - 0.08 - i * 0.04, Z] }, (u, v) => { const p = u * 2 - 1, a = p * 100 * D, r = 0.097 + big - i * 0.009 + 0.010 * (1 - v), y = -0.012 - i * 0.036 + lerp(-0.05 - 0.016 * (1 - p * p), 0.0, v); return [X + s * (r * cos(a) * 0.98 + 0.002), Y + y, Z + r * sin(a) * 1.08]; });
    lame(0, 0, 0, 1); lame(1, 0, 0, 1); lame(0, 0.017, 2, 9); lame(1, 0.013, 2, 9); lame(2, 0.008, 2, 9);
    // haute-piece (neck guard), gem boss, crest blades
    K.shell({ bone: pb, nu: 16, nv: 5, cell: C.lame, bead: 0.004, t0: 2, c: [s * 0.1, 0.12, 0] }, (u, v) => { const p = u * 2 - 1, a = p * 66 * D; return [s * (-0.058 - 0.022 * v + 0.05 * (1 - cos(a))), 0.082 + v * 0.062 * (1 - 0.6 * p * p) - 0.022 * p * p, 0.11 * sin(a)]; });
    for (const [t0, t1, R, u] of [[0, 1, 0.113, 0.02], [2, 9, 0.133, 0.022]]) { const ax = [s * 0.8, 0.6, 0], c = [s * R * 0.8, R * 0.56, 0]; K.ringT({ bone: pb, nu: 20, t0, t1 }, c, ax, u, 0.005); K.gem({ bone: pb, t0, t1, glow: 0.75 }, [c[0] - s * 0.002, c[1], 0], ax, u * 0.75, 0.011, 6); }
    for (let i = 0; i < 3; i++) K.feather({ bone: pb, t0: 3, m: i === 1 ? [1, 0, 0, 0] : trim }, [s * 0.07, 0.095, -0.05 + i * 0.045], [s * (0.75 + 0.1 * i), 0.85, -0.45 + i * 0.2], [0, 0, 1], 0.125 - abs(i - 1) * 0.03, 0.02, 0.009, [-s * 0.035, 0.04, -0.02]);
    for (let i = 0; i < 3; i++) K.gem({ bone: pb, t0: 4, glow: 0.42, tip: 3.4, dbl: 0.5, sx: 1, flow: 0.3 }, [s * (0.045 - i * 0.012), 0.112, -0.075 + i * 0.055], [s * (0.5 - i * 0.2), 1, -0.5 + i * 0.3], 0.0115, 0.036 - abs(i - 1) * 0.007, 5);
    /* rerebrace */
    K.shell({ bone: arm, nu: 16, nv: 8, cell: C.rere, bead: 0.0032, c: [0, -0.18, 0] }, (u, v) => { const a = (u * 2 - 1) * 128 * D, y = lerp(-0.243, -0.105, v), r = AR(-y)[0] + 0.011 + 0.005 * pow(1 - v, 5); return [s * r * cos(a), y, r * 1.06 * sin(a)]; });
    /* couter (elbow cop) on the half-angle bone, points backwards */
    const em = 'elm' + q;
    K.shell({ bone: em, nu: 14, nv: 12, cell: C.cop, bead: 0.0036 }, (u, v) => { const p = (u * 2 - 1), t = (v * 2 - 1), a = p * 100 * D, b = t * 62 * D, r = 0.062 + 0.017 * gau(p, 0.35) * gau(t, 0.35); return [s * r * sin(a) * cos(b) * 0.98, 0.062 * sin(b) * 1.05, -r * cos(a) * cos(b) + 0.004]; });
    K.shell({ bone: em, nu: 10, nv: 8, cell: C.cop, bead: 0.003, c: [0, 0, 0] }, (u, v) => { const a = u * PI, k = v * 0.05 + 0.006, w = cos((u - 0.5) * PI); return [s * (0.058 + 0.013 * v), (u * 2 - 1) * k * 0.95, 0.012 + (v - 0.4) * 0.02 + w * k * 0.55 - 0.012]; });
    /* vambrace + flared cuff (on forearm-twist bone) */
    const FR = (d) => AR(UA + d)[0];
    K.shell({ bone: tw, nu: 22, nv: 10, cell: C.vamb, bead: 0.0034, c: [0, -0.13, 0] }, (u, v) => { const a = (u * 2 - 1) * 172 * D, y = lerp(-0.225, -0.052 + 0.012 * cos(a), v), r = FR(-y) + 0.013 + 0.006 * pow(v, 6) - 0.002 * v; const k = 1 + 0.1 * gau(a, 0.35); return [s * r * cos(a) * k, y, r * sin(a) * 1.08]; });
    K.shell({ bone: tw, nu: 22, nv: 6, cell: C.lame, bead: 0.0036, c: [0, -0.2, 0] }, (u, v) => { const a = (u * 2 - 1) * 172 * D, y = lerp(-0.246, -0.165 + 0.026 * gau(a, 0.6), v), r = 0.0455 + 0.020 * pow(v, 1.6); return [s * r * cos(a), y, r * sin(a) * 1.06]; });
    for (let i = 0; i < 3; i++) K.feather({ bone: tw, t0: 3, m: trim }, [s * 0.055, -0.07 - i * 0.045, -0.018], [s * 0.7, 0.75, -0.7], [0, 1, 0], 0.075 - i * 0.012, 0.012, 0.005, [0, 0.02, 0]);
    /* gauntlet hand: palm toward the body (-s), thumb forward */
    const md = -s;
    K.tube({ bone: (x, y) => { const t = smoothstep(Y - UA - FA + 0.03, Y - UA - FA - 0.015, y); return [[tw, 1 - t + 1e-5], [hand, t]]; }, nu: 12, nv: 7, m: cloth, ao: 0.8, rough: 0.6, metric: [1, 1], c: (u, v) => [X, Y - UA - FA - 0.03, Z] }, (u, v) => { const a = u * TAU, y = lerp(0.03, -0.094, v), w = tab([[0, 0.03], [0.3, 0.032], [0.7, 0.042], [1, 0.038]])(v)[0], t = tab([[0, 0.028], [0.4, 0.021], [0.8, 0.018], [1, 0.012]])(v)[0]; return [X + t * sin(a), Y - UA - FA + y, Z + w * cos(a)]; });
    for (let i = 0; i < 3; i++) K.shell({ bone: hand, nu: 10, nv: 3, cell: C.lame, bead: 0.0026, c: [md * 0.03, -0.05, 0] }, (u, v) => { const a = (u * 2 - 1) * 80 * D, w = 0.041 + 0.003 * i, y = lerp(-0.036 - i * 0.026, 0.002 - i * 0.025, v); return [s * ((0.026 + 0.004 * (1 - v)) * cos(a) - 0.001 - i * 0.0015), y - 0.004 * (1 - abs(u * 2 - 1)), w * sin(a)]; });
    for (let f = 0; f < 4; f++) { const z = 0.033 - f * 0.0218, l1 = 0.042, l2 = [0.045, 0.049, 0.046, 0.036][f], r = 0.0102 - (f === 3 ? 0.001 : 0);
      K.ball({ bone: hand, m: [1, 0, 0, 0], cell: C.solid, uv: [0.02, 0.02, 0.05, 0.05], nu: 8, nv: 5 }, [s * 0.007, -0.088, z], [0.0125, 0.011, 0.0112]);
      K.tube({ bone: 'fa' + q, nu: 8, nv: 6, cell: C.trim, m: [1, 0, 0, 0], c: [0, -0.02, z] }, (u, v) => { const a = u * TAU, k = 1 + 0.14 * pow(v, 3); return [r * k * sin(a) * 1.05, 0.004 - v * (l1 + 0.004), z + r * k * cos(a)]; });
      K.ball({ bone: 'fb' + q, m: trim, cell: C.trim, nu: 8, nv: 5 }, [s * 0.001, 0, z], [0.0118, 0.0105, 0.0112]);
      K.tube({ bone: 'fb' + q, nu: 8, nv: 7, cell: C.trim, m: [1, 0, 0, 0], c: [0, -0.02, z] }, (u, v) => { const a = u * TAU, k = v < 0.5 ? 1 + 0.1 * pow(v * 2, 3) : pow(cos((v - 0.5) * PI * 0.97), 0.55); return [r * k * sin(a) - s * 0.004 * v * v, -v * l2, z + r * k * cos(a) * 0.96]; }); }
    K.feather({ bone: hand, nu: 8, nv: 5 }, [md * 0.004, -0.022, 0.028], [md * 0.5, -0.75, 0.42], [0, 0.4, 1], 0.046, 0.0145, 0.013, [0, 0, 0], 0.25); K.feather({ bone: hand, nu: 8, nv: 5 }, [md * 0.026, -0.053, 0.046], [md * 0.75, -0.55, -0.15], [0, 0.3, 1], 0.04, 0.0115, 0.0105, [0, 0, -0.006], 0.4);

    /* leg undersuit */
    const th = 'th' + q, kn = 'kn' + q, ft = 'ft' + q, HX = s * 0.1;
    const wLg = (x, y) => { const h = smoothstep(0.86, 0.955, y), t = smoothstep(0.545, 0.435, y); return [[th, (1 - t) * (1 - h * 0.65) + 1e-5], ['hips', h * 0.65], [kn, t]]; };
    const LR = tab([[0.44 - 0.5, 0.035], [0, 0.088], [0.08, 0.09], [0.2, 0.082], [0.32, 0.066], [0.43, 0.056], [0.5, 0.055], [0.58, 0.057], [0.7, 0.046], [0.8, 0.036], [0.87, 0.034]]); // from hip downward
    K.tube({ bone: wLg, nu: 16, nv: 30, m: mail, ao: dark, metric: [8, 24], c: (u, v) => [HX, 0.98 - v * 0.93, 0] }, (u, v) => { const d = lerp(-0.055, 0.86, v), r = LR(d)[0], a = u * TAU, cb = d > 0.45 ? -0.016 * gau(d - 0.58, 0.1) : 0; return [HX + r * sin(a) * 0.96, 0.92 - d, r * cos(a) * 1.04 + cb]; });
    /* cuisse */
    const TR = (d) => LR(d)[0];
    K.shell({ bone: th, nu: 22, nv: 12, cell: C.cuisse, bead: 0.0036, c: [0, -0.2, 0] }, (u, v) => { const p = u * 2 - 1, a = p * 122 * D + s * 0.32, y = lerp(-0.375 + 0.018 * (1 - abs(p)), -0.095 + 0.02 * p * s, v), r = TR(-y) + 0.013 + 0.005 * pow(1 - v, 6); const k = 0.006 * gau(p, 0.09); return [(r * 0.97) * sin(a), y, (r + k) * cos(a) * 1.05]; });
    /* poleyn (knee cop) + side wing + articulating lames */
    const km = 'knm' + q;
    K.shell({ bone: km, nu: 16, nv: 12, cell: C.cop, bead: 0.0042 }, (u, v) => { const p = (u * 2 - 1), t = (v * 2 - 1), a = p * 98 * D, b = t * 60 * D, r = 0.077 + 0.016 * gau(p, 0.3) * gau(t, 0.4); return [r * sin(a) * cos(b) * 0.98, 0.078 * sin(b), r * cos(a) * cos(b) + 0.002]; });
    K.shell({ bone: km, nu: 12, nv: 8, cell: C.cop, bead: 0.0034, c: [0, 0, 0] }, (u, v) => { const k = v * 0.064 + 0.008, w = cos((u - 0.5) * PI); return [s * (0.069 + 0.017 * v), (u * 2 - 1) * k * 0.9, -0.004 - w * k * 0.75 + 0.01]; });
    K.shell({ bone: (x, y) => [[km, 0.6], [th, 0.4]], nu: 14, nv: 4, cell: C.lame, bead: 0.003, c: [HX, 0.54, 0] }, (u, v) => { const a = (u * 2 - 1) * 95 * D, r = 0.074 + 0.005 * (1 - v); return [HX + r * sin(a) * 0.97, lerp(0.525, 0.565, v), r * cos(a) * 1.04]; });
    K.shell({ bone: (x, y) => [[km, 0.6], [kn, 0.4]], nu: 14, nv: 4, cell: C.lame, bead: 0.003, c: [HX, 0.44, 0] }, (u, v) => { const a = (u * 2 - 1) * 95 * D, r = 0.069 + 0.005 * v; return [HX + r * sin(a) * 0.97, lerp(0.408 - 0.012 * cos(a), 0.45, v), r * cos(a) * 1.04]; });
    for (let i = 0; i < 2; i++) K.feather({ bone: km, t0: 3, m: trim }, [0, 0.03 + i * 0.02, 0.075 - i * 0.006], [0, 1, 0.55 - i * 0.3], [1, 0, 0], 0.07 + i * 0.022, 0.016, 0.006, [0, 0, -0.012]);
    /* greave: shin and calf halves */
    const GR = (d) => TR(0.43 + d), gz = (d) => -0.016 * gau(d - 0.15, 0.1);
    K.shell({ bone: kn, nu: 24, nv: 16, cell: C.greave, bead: 0.0036, c: [0, -0.2, 0] }, (u, v) => { const p = u * 2 - 1, a = p * 108 * D, y = lerp(-0.378, -0.052 + 0.024 * (1 - abs(p)), v), d = -y, r = GR(d) + 0.013 + 0.007 * pow(1 - v, 7) + 0.004 * pow(v, 6); return [r * sin(a) * 0.98, y, (r + 0.009 * gau(p, 0.12)) * cos(a) * 1.06 + gz(d) * (cos(a) < 0 ? 1 : 0.35)]; });
    K.shell({ bone: kn, nu: 14, nv: 12, cell: C.rere, bead: 0.003, c: [0, -0.2, 0] }, (u, v) => { const a = PI + (u * 2 - 1) * 78 * D, y = lerp(-0.36, -0.075, v), d = -y, r = GR(d) + 0.0105; return [r * sin(a) * 0.98, y, r * cos(a) * 1.06 + gz(d)]; });
    /* sabaton (foot-local: ankle origin, ground at -0.07) */
    const F = tab([[-0.075, 0.018, 0.045], [-0.055, 0.036, 0.085], [-0.01, 0.043, 0.118], [0.04, 0.045, 0.1], [0.085, 0.05, 0.076], [0.13, 0.053, 0.058], [0.17, 0.046, 0.046], [0.2, 0.028, 0.034], [0.215, 0.006, 0.02]]), out = s * 0.012;
    const foot = (z, a, o) => { const [w, h] = F(z), c = cos(a), n = sin(a); return [out * smoothstep(0, 0.2, z) + (w + o) * sign(c) * pow(abs(c), 0.75), -0.066 + (n > 0 ? (h + o) * pow(n, 0.9) : 0.004 * n), z]; };
    K.tube({ bone: ft, nu: 18, nv: 14, cell: C.trim, m: [0.6, 0, 0, 0], ao: 0.45, rough: 0.6, c: [0, -0.04, 0.05] }, (u, v) => foot(lerp(-0.075, 0.215, v), u * TAU, 0));
    K.tube({ bone: (x, y) => { const t = smoothstep(0.13, 0.08, y); return [[kn, 1 - t + 1e-5], [ft, t]]; }, nu: 14, nv: 6, m: mail, ao: dark, metric: [4, 4], c: [HX, 0.1, -0.005] }, (u, v) => { const a = u * TAU, y = lerp(0.045, 0.16, v); return [HX + 0.04 * sin(a), y, 0.046 * cos(a) - 0.002]; });
    const Lm = [[-0.074, -0.02, 0.006], [0.012, 0.052, 0.013], [0.04, 0.08, 0.0115], [0.068, 0.108, 0.01], [0.096, 0.136, 0.0085], [0.124, 0.164, 0.007], [0.15, 0.214, 0.005]];
    Lm.forEach(([z0, z1, o], i) => K.shell({ bone: ft, nu: 14, nv: i === 6 ? 7 : 4, cell: i === 6 ? C.rere : C.lame, bead: 0.003, c: [0, -0.05, (z0 + z1) / 2] }, (u, v) => { const p = u * 2 - 1, z = lerp(z0, z1 + (i && i < 6 ? 0.012 * (1 - p * p) : 0), v); return foot(z, lerp(2, 178, u) * D, o + 0.0035 * v * (i < 6 ? 1 : 0)); }));
    K.shell({ bone: ft, nu: 14, nv: 5, cell: C.rere, bead: 0.0034, c: [0, 0, -0.01] }, (u, v) => { const a = (u * 2 - 1) * 118 * D, y = lerp(-0.012 - 0.018 * cos(a), 0.068, v), r = lerp(0.057, 0.05, v); return [r * sin(a) * 0.95, y, (r + 0.012 * (1 - v)) * cos(a) * 1.1 + 0.004]; });
  }
  // cape clasps
  for (const s of [1, -1]) { K.ringT({ bone: 'chest', nu: 18 }, [s * 0.112, 0.196, 0.062], [s * 0.2, 0.62, 0.75], 0.019, 0.005); K.gem({ bone: 'chest', glow: 0.7 }, [s * 0.112, 0.196, 0.062], [s * 0.2, 0.62, 0.75], 0.014, 0.008, 6); }
  return K;
}

const BLADE = [[0.86, 0.0235], [0.92, 0.026], [0.98, 0.031], [1.03, 0.034], [1.1, 0.041]]; // length, half width
const GRD = 0.062; // guard distance from fist centre
function modelSword() {
  const K = new Kit(), b = 'sword', trim = [0, 1, 0, 0], F = { flow: 0.75, flowZ: 0.9 };
  for (let t = 0; t < 5; t++) {
    const [L, W] = BLADE[t], T = { bone: b, t0: t, t1: t, ...F };
    const wf = [(v) => 1 - 0.28 * v, (v) => 1 - 0.3 * v + 0.05 * sin(v * 7), (v) => 0.92 - 0.12 * v + 0.2 * gau(v - 0.62, 0.22), (v) => 1.05 - 0.3 * v + 0.12 * gau(v - 0.03, 0.05) + 0.1 * gau(v - 0.55, 0.2), (v) => { const k = (v * 7) % 1; return 1.0 - 0.18 * v + 0.13 * (1 - k) * smoothstep(0.05, 0.12, v); }][t];
    const prof = (v) => W * wf(v) * (v > 0.86 ? pow(1 - (v - 0.86) / 0.1401, 0.62) : 1), th = 0.0068 + t * 0.0009;
    for (const s of [1, -1]) K.shell({ ...T, nu: 8, nv: t === 4 ? 56 : 26, cell: C.blade, m: [0.5, 0, 0, 0], ao: 0.4, rough: 0.34, glow: 1.45, bead: 0, open: 1, c: [0, 0, 0.5] }, (u, v) => { const x = u * 2 - 1, w = max(0.0004, prof(v)); return [s * th * (1 - pow(abs(x), 1.6)) * (1 - 0.45 * v) * min(1, w / W * 2.2), x * w, GRD + L * v]; });
    // grip, wrapped
    K.tube({ ...T, nu: 10, nv: 26, m: [0, 0, 1, 0], rough: 0.55, ao: 1.4, metric: [1, 1], c: (u, v) => [0, 0, -0.17 + v * 0.225] }, (u, v) => { const a = u * TAU, z = lerp(-0.17, GRD - 0.008, v), r = 0.0125 + 0.0035 * sin(v * PI) + 0.0012 * sin(v * 95 + a); return [r * 0.85 * cos(a), r * 1.1 * sin(a), z]; });
    for (const z of [-0.168, -0.055, 0.052]) K.ringT({ ...T, nu: 12 }, [0, 0, z], [0, 0, 1], 0.0148, 0.0036);
    // pommel
    K.ball({ ...T, m: trim, cell: C.trim, nu: 12, nv: 7, rough: 0.28 }, [0, 0, -0.19], [0.015, 0.024 + t * 0.002, 0.022]); for (const s of [1, -1]) K.gem({ ...T, glow: 0.7 }, [s * 0.013, 0, -0.19], [s, 0, 0], 0.0115, 0.006, 6);
    // guard
    const gw = [0.095, 0.115, 0.115, 0.125, 0.13][t], bendz = [0.0, 0.03, -0.035, 0.05, 0.06][t];
    K.ball({ ...T, m: [1, 0, 0, 0], cell: C.trim, nu: 14, nv: 8 }, [0, 0, GRD - 0.002], [0.0165, W * 1.12, 0.021]);
    for (const s of [1, -1]) {
      K.feather({ ...T, m: trim, nv: 9 }, [0, s * 0.014, GRD - 0.004], [0, s, 0], [0, 0, 1], gw, 0.0125 + t * 0.001, 0.0095, [0, 0, bendz], 0.35);
      K.gem({ ...T, glow: 0.75 }, [s * 0.014, 0, GRD - 0.001], [s, 0, 0], 0.0125 + t * 0.001, 0.008, 6); K.ringT({ ...T, nu: 14 }, [s * 0.0145, 0, GRD - 0.001], [1, 0, 0], 0.0145 + t * 0.001, 0.003);
      if (t >= 1) K.ball({ ...T, m: trim, cell: C.trim, nu: 8, nv: 5 }, [0, s * (gw + 0.012), GRD - 0.004 + bendz * 0.95], [0.008, 0.009, 0.009]);
      if (t >= 2) K.feather({ ...T, m: [1, 0, 0, 0] }, [0, s * 0.02, GRD + 0.004], [0, s * 0.7, 1], [0, 1, 0], 0.07 + t * 0.012, 0.011, 0.006, [0, -s * 0.022, 0.02]);
      if (t >= 3) K.feather({ ...T, m: trim }, [0, s * 0.035, GRD - 0.004], [0, s, -0.55], [0, 0, 1], 0.075, 0.01, 0.006, [0, 0, -0.02]);
      if (t === 4) K.gem({ ...T, glow: 0.5, tip: 3, dbl: 1 }, [0, s * (gw + 0.012), GRD + bendz], [0, s * 0.5, 1], 0.009, 0.02, 5);
    }
  }
  return K;
}

/** Where the glow of each weapon kind starts and ends along the haft, and its half width. */
const REACH = { sword: [GRD + 0.12, 0, 0.12], axe: [0.42, 0.78, 0.3], spear: [0.95, 1.52, 0.13], hammer: [0.4, 0.72, 0.24] };
const reachOf = (kind, t) => (kind === 'sword' ? [REACH.sword[0], GRD + BLADE[t][0], 0.12] : REACH[kind]);
/** Haft with a wrapped grip, rings and a pommel, shared by everything that is not a sword. */
function haft(K, T, z0, z1, r, t) {
  K.tube({ ...T, nu: 12, nv: 20, m: [0, 0, 1, 0], rough: 0.7, ao: 1.1, metric: [1, 3], c: (u, v) => [0, 0, lerp(z0, z1, v)] }, (u, v) => { const a = u * TAU, q = r * (1 + 0.05 * sin(v * 40)); return [q * cos(a), q * sin(a), lerp(z0, z1, v)]; });
  K.tube({ ...T, nu: 10, nv: 26, m: [0, 0, 1, 0], rough: 0.5, ao: 1.4, metric: [1, 1], c: (u, v) => [0, 0, -0.17 + v * 0.3] }, (u, v) => { const a = u * TAU, z = lerp(-0.17, 0.13, v), q = r * 1.12 + 0.0022 * sin(v * 110 + a); return [q * cos(a), q * sin(a), z]; });
  for (const z of [-0.175, 0.135, z1 - 0.1]) K.ringT({ ...T, nu: 14 }, [0, 0, z], [0, 0, 1], r * 1.25, 0.005);
  K.ball({ ...T, m: [0, 1, 0, 0], cell: C.trim, nu: 12, nv: 7, rough: 0.28 }, [0, 0, z0], [r * 1.6, r * 1.6, r * 1.9]); K.gem({ ...T, glow: 0.8, tip: 2 }, [0, 0, z0 - r * 1.5], [0, 0, -1], r, r * 1.4, 6);
  if (t > 1) for (let i = 0; i < t; i++) K.ringT({ ...T, nu: 12 }, [0, 0, lerp(0.2, z1 - 0.16, i / t)], [0, 0, 1], r * 1.18, 0.0035);
}
const plate = (T, m = [0.5, 0, 0, 0]) => ({ ...T, cell: C.blade, m, ao: 0.4, rough: 0.34, glow: 1.45, bead: 0, open: 1 });
function modelAxe() {
  const K = new Kit(), trim = [0, 1, 0, 0];
  for (let t = 0; t < 5; t++) {
    const T = { bone: 'sword', t0: t, t1: t, flow: 0.75, flowZ: 0.9 }, R = [0.17, 0.19, 0.22, 0.24, 0.265][t], H = [0.13, 0.16, 0.2, 0.225, 0.26][t], zc = 0.6, sides = t > 2 ? [1, -1] : [1];
    haft(K, T, -0.3, 0.74, 0.0165, t);
    for (const y of sides) for (const s of [1, -1]) K.shell({ ...plate(T), nu: 14, nv: 22, c: [0, y * R * 0.5, zc] }, (u, v) => { const w = v * 2 - 1, h = lerp(0.045, H, pow(u, 1.7)), beard = t === 2 || t === 3 ? -0.05 * u * u * max(0, -w) : 0; return [s * (0.017 * (1 - pow(u, 1.5)) + 0.0006), y * (0.012 + u * R * (1 - 0.3 * w * w * u)), zc + w * h + beard]; });
    if (sides.length < 2) K.feather({ ...T, m: [1, 0, 0, 0] }, [0, -0.012, zc], [0, -1, -0.12], [0, 0, 1], 0.12 + t * 0.02, 0.022, 0.012);
    if (t > 0) K.feather({ ...T, m: [1, 0, 0, 0] }, [0, 0, 0.73], [0, 0, 1], [0, 1, 0], 0.08 + t * 0.022, 0.016, 0.01);
    K.ball({ ...T, m: trim, cell: C.trim, nu: 14, nv: 9 }, [0, 0, zc], [0.027, 0.032, 0.062]); for (const s of [1, -1]) K.gem({ ...T, glow: 0.8 }, [s * 0.024, 0, zc], [s, 0, 0], 0.017 + t * 0.002, 0.01, 6);
  }
  return K;
}
function modelSpear() {
  const K = new Kit(), trim = [0, 1, 0, 0];
  for (let t = 0; t < 5; t++) {
    const T = { bone: 'sword', t0: t, t1: t, flow: 0.75, flowZ: 0.9 }, L = [0.3, 0.34, 0.4, 0.44, 0.5][t], W = [0.034, 0.038, 0.045, 0.048, 0.056][t], z0 = 1.02;
    haft(K, T, -0.62, z0 + 0.03, 0.0145, t);
    for (const s of [1, -1]) K.shell({ ...plate(T), nu: 8, nv: 26, c: [0, 0, z0 + L / 2] }, (u, v) => { const x = u * 2 - 1, w = max(0.0004, W * (0.42 + 0.58 * sin(min(1, v * 2.6) * PI / 2)) * pow(1 - v, 0.72) * 1.35); return [s * 0.013 * (1 - pow(abs(x), 1.6)) * (1 - 0.7 * v), x * w, z0 + L * v]; });
    K.ball({ ...T, m: trim, cell: C.trim, nu: 12, nv: 8 }, [0, 0, z0], [0.022, 0.024, 0.045]); for (const s of [1, -1]) K.gem({ ...T, glow: 0.8 }, [s * 0.02, 0, z0], [s, 0, 0], 0.013, 0.008, 6);
    if (t > 0) for (const s of [1, -1]) K.feather({ ...T, m: t > 2 ? trim : [1, 0, 0, 0] }, [0, s * 0.012, z0 + 0.01], [0, s, 0.45 + t * 0.12], [0, 0, 1], 0.075 + t * 0.022, 0.014 + t * 0.001, 0.008, [0, 0, 0.03 * t]);
    if (t > 3) for (const s of [1, -1]) K.feather({ ...T, m: trim }, [0, s * 0.012, z0 - 0.03], [0, s, -0.8], [0, 0, 1], 0.09, 0.012, 0.007, [0, 0, -0.03]);
  }
  return K;
}
function modelHammer() {
  const K = new Kit(), trim = [0, 1, 0, 0];
  for (let t = 0; t < 5; t++) {
    const T = { bone: 'sword', t0: t, t1: t, flow: 0.75, flowZ: 0.9 }, R = [0.062, 0.07, 0.078, 0.085, 0.092][t], L = [0.13, 0.15, 0.165, 0.18, 0.2][t], zc = 0.62, sq = (c) => sign(c) * pow(abs(c), 0.45);
    haft(K, T, -0.32, 0.6, 0.0175, t);
    K.tube({ ...T, m: [1, 0, 0, 0], cell: C.lame, nu: 24, nv: 30, rough: 0.42, ao: 0.8, c: (u, v) => [0, lerp(-L, L, v), zc] }, (u, v) => { const a = u * TAU, e = min(v, 1 - v) * 2, y = lerp(-L, L, v), r = R * min(1, sqrt(max(0, e) / 0.07) + 0.001) * (1 - 0.2 * gau(v - 0.5, 0.16)) * (1 + 0.1 * gau(e - 0.2, 0.05)); return [r * sq(cos(a)), y, zc + r * sq(sin(a))]; });
    for (const s of [1, -1]) {
      for (const q of [0.55, 0.92]) K.tube({ ...T, m: trim, cell: C.trim, nu: 24, nv: 6, rough: 0.3, c: [0, s * L * q, zc] }, (u, v) => { const a = u * TAU, r = R * (1.03 + 0.05 * sin(v * PI)); return [r * sq(cos(a)), s * L * q + (v - 0.5) * 0.018, zc + r * sq(sin(a))]; });
      K.gem({ ...T, glow: 0.8 }, [s * R * 0.8, 0, zc], [s, 0, 0], 0.024 + t * 0.002, 0.013, 8); if (t > 1) K.gem({ ...T, glow: 0.7, tip: 1.6 }, [0, s * L * 0.98, zc], [0, s, 0], R * 0.55, 0.02 + t * 0.006, 4);
      if (t > 2) for (const x of [1, -1]) K.gem({ ...T, glow: 0.7 }, [x * R * 1.0, s * L * 0.74, zc], [x, 0, 0], 0.014, 0.008, 6);
    }
    if (t > 0) K.feather({ ...T, m: trim }, [0, 0, zc + R * 0.8], [0, 0, 1], [0, 1, 0], 0.06 + t * 0.022, 0.02, 0.013);
  }
  return K;
}
const MAKERS = { sword: modelSword, axe: modelAxe, spear: modelSpear, hammer: modelHammer };
/** The living part of an elemental weapon: flames, frost or lightning playing around the blade. */
const AURA_COLOR = { fire: [0xff7a1e, 0xff3a08, 0x7a5a50], ice: [0x8fe4ff, 0x4aa8ff, 0xa8c6d8], lightning: [0xc4b0ff, 0x7a5cff, 0x80789a] }; // light a, light b, metal
const AURA_FRAG = `uniform float uT,uMode; uniform vec3 uC; varying vec2 vQ;
float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.55); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
void main(){ float x=vQ.x*2.-1., y=vQ.y, a=0.; vec3 c=uC; float ends=smoothstep(0.,.12,y)*smoothstep(1.,.72,y);
  if(uMode<.5){ float f=n(vec2(x*2.6+3.,y*5.-uT*3.4))*.65+n(vec2(x*6.,y*11.-uT*6.))*.35; float w=(.75-.45*y)*(.45+.9*f); a=smoothstep(w,w*.25,abs(x))*smoothstep(.22,.62,f+.25*(1.-abs(x)))*ends; c=mix(uC,vec3(1.,.82,.35),a*a*.8)*(1.+1.4*a); a*=.42; }
  else if(uMode<1.5){ float m=n(vec2(x*2.+uT*.35,y*4.-uT*.5))*n(vec2(x*4.-uT*.2,y*7.)); a=smoothstep(1.,.1,abs(x))*m*.95*ends; vec2 g=floor(vec2(x*7.,y*16.)); float s=step(.86,h(g))*pow(.5+.5*sin(uT*4.+h(g+3.)*40.),8.); vec2 q=fract(vec2(x*7.,y*16.))-.5; a+=s*smoothstep(.4,.0,abs(q.x)+abs(q.y))*1.4*ends; }
  else { float t=floor(uT*17.); for(int i=0;i<3;i++){ float k=float(i)*7.3; float p=(n(vec2(y*6.+k,t+k))-.5)*1.3+(n(vec2(y*19.+k,t*1.7+k))-.5)*.55; float on=step(.35,h(vec2(t,k))); a+=on*(.035/(abs(x-p)+.02)-.05)*(i==0?1.:.6); } a=max(0.,a)*ends*smoothstep(1.,.75,abs(x)); c=mix(uC,vec3(1.),min(1.,a*.55))*1.6; }
  gl_FragColor=vec4(c*a,1.); }`;
let AURA_GEO = null, SHARD = null;
function makeAura() {
  if (!AURA_GEO) { AURA_GEO = new THREE.BufferGeometry(); const p = [], uv = [], ix = []; for (let k = 0; k < 3; k++) { const a = k / 3 * PI, c = cos(a), s = sin(a), b = k * 4; for (const [x, z] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { p.push(x * c, x * s, z); uv.push(x / 2 + 0.5, z); } ix.push(b, b + 1, b + 2, b, b + 2, b + 3); } AURA_GEO.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); AURA_GEO.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); AURA_GEO.setIndex(ix); }
  const u = { uT: { value: 0 }, uMode: { value: 0 }, uC: { value: new THREE.Color() } }, m = new THREE.Mesh(AURA_GEO, new THREE.ShaderMaterial({ uniforms: u, vertexShader: 'varying vec2 vQ; void main(){ vQ=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: AURA_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
  m.frustumCulled = false; m.renderOrder = 9; m.visible = false; return m;
}
function shardGeo() { // icicles grown over the blade, unit length along z
  if (SHARD) return SHARD; const parts = [], r = (i) => (i * 0.618) % 1;
  for (let i = 0; i < 16; i++) { const g = new THREE.ConeGeometry(0.011 + 0.01 * r(i), 0.09 + 0.09 * r(i + 5), 5), s = i % 2 ? 1 : -1; g.translate(0, 0.04, 0).rotateX(PI / 2 - s * (0.5 + 0.5 * r(i + 2))).rotateZ((r(i + 9) - 0.5) * 1.6); g.translate(0, s * 0.018, 0); g.userData = { z: 0.04 + 0.86 * i / 16 }; parts.push(g); }
  return (SHARD = parts);
}

/* ------------------------------------------------------------------ poses */
// Everything lives in IK space so blending is a plain lerp: hands in chest space, feet in body space, angles in degrees.
const CH = { hp: 3, hr: 3, cr: 3, nr: 3, rh: 3, rd: 3, re: 3, lh: 3, ld: 3, le: 3, two: 1, cl: 1, cr2: 1, lw: 1, lf: 3, lr: 3, rf: 3, rr: 3, br: 3, bp: 3 };
const O = {}; let NP = 0; for (const k in CH) { O[k] = NP; NP += CH[k]; }
const LOW0 = O.lf, REST = { hp: [0, -0.012, 0], hr: [0, 0, 0], cr: [0, 0, 0], nr: [0, 0, 0], rh: [-0.315, -0.28, 0.07], rd: [-0.32, -0.6, 0.75], re: [-0.8, -0.2, -1], lh: [0.305, -0.29, 0.06], ld: [-0.35, 0.1, 1], le: [0.8, -0.2, -1], two: 0, cl: 0.35, cr2: 1, lw: 0, lf: [0.125, 0.07, 0.06], lr: [0, 14, 0], rf: [-0.125, 0.07, -0.07], rr: [0, -24, 0], br: [0, 0, 0], bp: [0, 0, 0] };
const mkPose = (o = {}, base = REST) => { const a = new Float32Array(NP), s = { ...base, ...o }; for (const k in CH) { const v = s[k]; if (CH[k] === 1) a[O[k]] = v; else for (let i = 0; i < 3; i++) a[O[k] + i] = v[i]; } return a; };
const seq = (keys, base = REST) => { let cur = { ...base }; const T = [], A = []; for (const [t, o] of keys) { cur = { ...cur, ...o }; T.push(t); A.push(mkPose(cur)); } return { T, A }; };
const GUARD = { hp: [0, -0.07, 0], hr: [4, -18, 0], cr: [6, -8, 0], rh: [-0.27, -0.12, 0.27], rd: [0.1, 0.75, 0.65], lh: [0.2, -0.05, 0.3], ld: [-0.6, 0.7, 0.2], cl: 0.6, lf: [0.14, 0.07, 0.24], lr: [0, 12, 0], rf: [-0.16, 0.07, -0.24], rr: [8, -38, 0] };
const G0 = { ...REST, ...GUARD };
const ACT = {
  attack1: seq([ // high right to low left
    [0, {}], [0.27, { hp: [-0.05, -0.1, -0.07], hr: [2, -34, 3], cr: [-6, -44, -8], rh: [-0.40, 0.34, -0.08], rd: [-0.25, 0.72, -0.62], re: [-1, 0.1, -0.5], lh: [0.12, 0.06, 0.38], ld: [-0.4, 0.9, 0.2] }],
    [0.4, { hp: [0, -0.11, 0.05], hr: [5, -8, 0], cr: [4, -14, -4], rh: [-0.38, 0.29, 0.22], rd: [-0.62, 0.62, -0.4], re: [-1, -0.2, -0.2], lh: [0.22, -0.04, 0.24] }],
    [0.5, { hp: [0.04, -0.12, 0.13], hr: [8, 16, -2], cr: [12, 20, 5], rh: [-0.09, 0.07, 0.47], rd: [-0.28, 0.12, 0.95], re: [-0.9, -0.5, 0], lh: [0.32, -0.16, 0.02], rr: [28, -30, 0], rf: [-0.15, 0.1, -0.2], lf: [0.14, 0.07, 0.34] }],
    [0.6, { hp: [0.06, -0.13, 0.15], hr: [8, 32, -3], cr: [14, 38, 8], rh: [0.19, -0.12, 0.4], rd: [0.86, -0.35, 0.36], lh: [0.35, -0.2, -0.12] }],
    [0.75, { hp: [0.06, -0.12, 0.14], hr: [7, 34, -3], cr: [12, 42, 7], rh: [0.24, -0.15, 0.32], rd: [0.82, -0.3, -0.45] }], [1, { hp: [0.02, -0.08, 0.08], hr: [4, 18, 0], cr: [7, 26, 3], rh: [0.16, -0.1, 0.34], rd: [0.85, 0.1, -0.1] }]], G0),
  attack2: seq([ // backhand, left to right rising
    [0, { hr: [5, 20, 0], cr: [8, 30, 2], rh: [0.18, -0.08, 0.33], rd: [0.85, 0.1, -0.2] }], [0.26, { hp: [0.05, -0.12, -0.03], hr: [6, 34, 0], cr: [8, 48, 6], rh: [0.2, 0.0, 0.26], rd: [0.62, 0.3, -0.72], re: [-0.6, -0.7, 0.2], lh: [0.32, -0.12, 0.12] }],
    [0.4, { hp: [0.02, -0.12, 0.05], hr: [6, 10, 0], cr: [8, 16, 2], rh: [0.1, 0.0, 0.42], rd: [0.9, 0.12, 0.05], re: [-0.8, -0.6, 0.1] }],
    [0.5, { hp: [-0.02, -0.11, 0.12], hr: [6, -12, 0], cr: [6, -14, -2], rh: [-0.14, 0.04, 0.48], rd: [0.18, 0.06, 0.98], re: [-0.9, -0.5, -0.1], lh: [0.34, -0.12, -0.05], rf: [-0.16, 0.07, 0.3], rr: [0, -10, 0], lf: [0.14, 0.1, -0.2], lr: [26, 24, 0] }],
    [0.6, { hr: [5, -30, 0], cr: [2, -34, -6], rh: [-0.42, 0.1, 0.27], rd: [-0.88, 0.22, 0.4], lh: [0.36, -0.08, -0.1] }],
    [0.76, { hr: [4, -34, 0], cr: [0, -40, -7], rh: [-0.46, 0.13, 0.1], rd: [-0.75, 0.3, -0.58] }], [1, { hp: [0, -0.08, 0.05], hr: [4, -22, 0], cr: [4, -18, -2], rh: [-0.38, 0.0, 0.16], rd: [-0.7, 0.55, -0.2] }]], G0),
  attack3: seq([ // full spin finisher (body yaw handled through br.y)
    [0, { hr: [4, -22, 0], cr: [4, -20, 0], rh: [-0.36, 0.02, 0.14], rd: [-0.7, 0.4, -0.3] }],
    [0.24, { hp: [0, -0.2, -0.04], hr: [10, 30, 0], cr: [14, 46, 4], rh: [0.16, -0.1, 0.3], rd: [0.7, -0.1, -0.7], re: [-0.7, -0.6, 0.2], lh: [0.3, -0.1, 0.18], br: [0, 25, 0] }],
    [0.36, { hp: [0, -0.1, 0], hr: [6, 0, 0], cr: [6, 24, 0], rh: [0.05, 0.02, 0.36], rd: [0.95, 0, -0.1], br: [0, -100, 0], lf: [0.14, 0.12, 0.05], rf: [-0.14, 0.08, 0.0], lr: [15, 10, 0], rr: [10, -10, 0] }],
    [0.5, { hp: [0, -0.14, 0.1], hr: [8, -4, 0], cr: [10, -14, -4], rh: [-0.2, 0.04, 0.47], rd: [-0.1, 0.0, 1], br: [0, -326, 0], lh: [0.36, 0, -0.1], lf: [0.17, 0.07, 0.3], rf: [-0.18, 0.09, -0.24], rr: [20, -30, 0], lr: [0, 10, 0] }],
    [0.61, { hr: [8, -14, 0], cr: [10, -34, -6], rh: [-0.44, 0.02, 0.24], rd: [-0.92, 0.04, 0.3], br: [0, -354, 0] }], [0.78, { hr: [8, -16, 0], cr: [8, -42, -6], rh: [-0.46, 0.04, 0.06], rd: [-0.7, 0.1, -0.7], br: [0, -360, 0] }], [1, { hp: [0, -0.09, 0.03], hr: [4, -14, 0], cr: [5, -18, 0], rh: [-0.36, -0.1, 0.16], rd: [-0.6, 0.3, 0.3] }]], G0),
  heavy: seq([ // two-handed overhead cleave with a hop
    [0, {}], [0.16, { hp: [0, -0.2, -0.04], hr: [12, -14, 0], cr: [14, -16, 0], rh: [-0.18, -0.12, 0.32], rd: [0.1, 0.5, 0.8], two: 1, cl: 1 }],
    [0.34, { hp: [0, 0.06, -0.05], hr: [-8, -8, 0], cr: [-20, -10, -3], rh: [-0.13, 0.5, 0.06], rd: [0.05, 0.42, -0.9], re: [-1, 0.3, 0.3], le: [1, 0.3, 0.3], two: 1, lf: [0.13, 0.22, 0.12], lr: [18, 5, 0], rf: [-0.13, 0.12, -0.2], rr: [35, -15, 0] }],
    [0.42, { hp: [0, 0.03, 0.06], hr: [0, -2, 0], cr: [-8, -2, 0], rh: [-0.11, 0.48, 0.26], rd: [0.02, 0.88, -0.48], lf: [0.14, 0.13, 0.36] }],
    [0.5, { hp: [0, -0.22, 0.14], hr: [16, 4, 0], cr: [24, 4, 0], rh: [-0.08, 0.06, 0.48], rd: [0, -0.12, 1], re: [-1, -0.4, 0], le: [1, -0.4, 0], lf: [0.15, 0.07, 0.44], lr: [0, 6, 0], rf: [-0.16, 0.12, -0.2], rr: [32, -20, 0] }],
    [0.57, { hp: [0, -0.3, 0.17], hr: [22, 6, 0], cr: [32, 6, 0], rh: [-0.05, -0.16, 0.42], rd: [0.02, -0.5, 0.86] }], [0.74, { hp: [0, -0.29, 0.16], hr: [21, 6, 0], cr: [30, 5, 0], rh: [-0.05, -0.17, 0.4], rd: [0.02, -0.5, 0.86] }], [1, { hp: [0, -0.1, 0.06], hr: [6, -8, 0], cr: [8, -6, 0], rh: [-0.2, -0.12, 0.32], rd: [0.05, 0.4, 0.9], two: 0.6 }]], G0),
  cast: seq([[0, {}], [0.3, { hp: [0, -0.1, -0.07], hr: [2, 26, 0], cr: [0, 36, 4], lh: [0.36, -0.02, -0.02], ld: [-0.3, 0.9, 0.2], le: [0.8, -0.6, -1], lw: 0.2, cl: 0.9, rh: [-0.28, -0.1, 0.28], rd: [-0.3, 0.55, 0.75] }], [0.42, { hr: [4, 6, 0], cr: [4, 4, 0], lh: [0.24, 0.06, 0.25], cl: 0.3, lw: 0.7 }],
    [0.5, { hp: [0, -0.12, 0.12], hr: [6, -20, 0], cr: [8, -30, -4], lh: [0.1, 0.17, 0.5], ld: [-0.75, 0.65, 0], cl: 0.02, lw: 1, rh: [-0.36, -0.2, -0.1], rd: [-0.7, -0.35, -0.3], lf: [0.14, 0.07, 0.36], rr: [22, -30, 0] }], [0.72, { cr: [8, -31, -4], lh: [0.1, 0.18, 0.5] }], [1, { hp: [0, -0.07, 0.03], hr: [3, -8, 0], cr: [4, -8, 0], lh: [0.24, -0.1, 0.28], cl: 0.35, lw: 0.2 }]], G0),
  nova: seq([[0, {}], [0.32, { hp: [0, 0.03, 0], hr: [-4, 0, 0], cr: [-16, 0, 0], nr: [-12, 0, 0], rh: [-0.12, 0.42, 0.26], rd: [0, -0.96, 0.22], re: [-1, 0.2, 0], le: [1, 0.2, 0], two: 1, cl: 1, lf: [0.13, 0.09, 0.1], lr: [12, 10, 0], rf: [-0.13, 0.09, -0.1], rr: [14, -10, 0] }],
    [0.5, { hp: [0, -0.4, 0.0], hr: [16, 0, 0], cr: [22, 0, 0], nr: [16, 0, 0], rh: [-0.07, 0.02, 0.42], rd: [0, -0.92, 0.34], lf: [0.16, 0.07, 0.32], lr: [0, 8, 0], rf: [-0.14, 0.15, -0.34], rr: [62, -8, 0] }], [0.74, { hp: [0, -0.42, 0] }], [1, { hp: [0, -0.12, 0], hr: [6, 0, 0], cr: [8, 0, 0], nr: [0, 0, 0], rh: [-0.24, -0.1, 0.3], rd: [0, 0.1, 1], two: 0, lf: [0.14, 0.07, 0.2], rf: [-0.16, 0.07, -0.2], rr: [8, -30, 0] }]], G0),
  dodge: seq([[0, {}], [0.2, { hp: [0, -0.42, 0], hr: [28, 0, 0], cr: [42, 0, 0], nr: [34, 0, 0], rh: [-0.3, -0.12, 0.28], rd: [-0.92, 0.1, 0.35], lh: [0.24, -0.16, 0.3], cl: 1, lf: [0.12, 0.2, 0.14], rf: [-0.12, 0.2, 0.06], lr: [20, 0, 0], rr: [20, 0, 0] }], [0.66, { hp: [0, -0.44, 0] }], [1, { hp: [0, -0.16, 0.02], hr: [12, 0, 0], cr: [14, 0, 0], nr: [0, 0, 0], rh: [-0.3, -0.14, 0.2], rd: [-0.6, 0.1, 0.75], lf: [0.14, 0.07, 0.24], rf: [-0.14, 0.09, -0.2], lr: [0, 5, 0], rr: [16, -12, 0] }]], G0),
  hit: seq([[0, {}], [0.22, { hp: [0.02, -0.08, -0.13], hr: [-10, 14, 3], cr: [-20, 26, 8], nr: [-14, 8, 6], rh: [-0.42, -0.05, 0.06], rd: [-0.7, 0.2, 0.6], lh: [0.4, 0.06, 0.12], cl: 0.05, lf: [0.14, 0.11, 0.18], lr: [-14, 10, 0] }], [0.5, { hp: [0, -0.11, -0.09], hr: [6, 6, 0], cr: [12, 10, 2], nr: [8, 0, 0], rh: [-0.33, -0.14, 0.2] }], [1, { hp: [0, -0.05, 0], hr: [3, -6, 0], cr: [4, -4, 0], nr: [0, 0, 0], lf: [0.14, 0.07, 0.2], lr: [0, 10, 0] }]], G0),
  parry: seq([[0, {}], [0.25, { hr: [2, 14, 0], cr: [2, 24, 4], rh: [0.04, 0.0, 0.34], rd: [0.5, 0.84, 0.1], lh: [0.2, 0.02, 0.32] }], [0.5, { hp: [-0.02, -0.08, 0.06], hr: [2, -16, 0], cr: [-4, -26, -6], rh: [-0.36, 0.28, 0.32], rd: [-0.42, 0.88, 0.2], lh: [0.36, -0.04, 0.12], cl: 0.1 }], [0.7, { cr: [-6, -30, -7], rh: [-0.42, 0.3, 0.24] }], [1, {}]], G0),
  land: seq([[0, { hp: [0, -0.1, 0] }], [0.3, { hp: [0, -0.3, 0], hr: [16, 0, 0], cr: [18, 0, 0], nr: [-6, 0, 0], rh: [-0.42, -0.08, 0.06], rd: [-0.75, -0.05, 0.6], lh: [0.4, -0.08, 0.1], cl: 0.1, lf: [0.17, 0.07, 0.16], rf: [-0.17, 0.09, -0.16], rr: [18, -18, 0] }], [1, { hp: [0, -0.04, 0], hr: [2, 0, 0], cr: [3, 0, 0], nr: [0, 0, 0], rh: REST.rh, rd: REST.rd, lh: REST.lh, lf: REST.lf, rf: REST.rf, rr: REST.rr, cl: 0.35 }]]),
  mantle: seq([[0, { hp: [0, -0.1, 0], hr: [8, 0, 0], cr: [4, 0, 0], rh: [-0.24, 0.32, 0.38], lh: [0.24, 0.32, 0.38], ld: [-1, 0.2, 0], rd: [1, 0.2, 0], cl: 0.7, lf: [0.13, 0.2, 0.2], rf: [-0.13, -0.05, 0.05], lr: [10, 0, 0], rr: [40, 0, 0] }], [0.4, { hp: [0, -0.14, 0.04], hr: [30, 0, 0], cr: [28, 0, 0], nr: [-10, 0, 0], rh: [-0.24, -0.14, 0.34], lh: [0.24, -0.14, 0.34], lf: [0.14, 0.42, 0.28], rf: [-0.12, 0.1, -0.18], rr: [55, 0, 0] }], [0.7, { hp: [0, -0.3, 0.06], hr: [24, 0, 0], cr: [22, 0, 0], rh: [-0.28, -0.26, 0.26], lh: [0.26, -0.26, 0.26], lf: [0.14, 0.09, 0.26], rf: [-0.13, 0.22, -0.1], lr: [0, 0, 0] }], [1, { hp: REST.hp, hr: [0, 0, 0], cr: [2, 0, 0], nr: [0, 0, 0], rh: REST.rh, rd: REST.rd, lh: REST.lh, ld: REST.ld, lf: REST.lf, rf: REST.rf, rr: REST.rr, lr: REST.lr }]]),
  drink: seq([[0, {}], [0.3, { hr: [0, 6, 0], cr: [-6, 8, 0], nr: [-10, -4, 0], lh: [0.12, 0.2, 0.26], ld: [-0.75, 0.6, 0.1], le: [1, -0.5, 0], cl: 0.85 }], [0.5, { cr: [-13, 6, 0], nr: [-24, -4, 0], lh: [0.09, 0.27, 0.23], ld: [-0.8, 0.2, -0.3] }], [0.74, { cr: [-13, 6, 0], lh: [0.09, 0.275, 0.23] }], [1, { cr: [0, 0, 0], nr: [0, 0, 0], lh: REST.lh, ld: REST.ld, cl: 0.35 }]]),
  levelup: seq([[0, {}], [0.22, { hp: [0, -0.2, 0], hr: [12, 0, 0], cr: [20, 0, 0], nr: [14, 0, 0], rh: [-0.26, -0.2, 0.28], rd: [0.2, -0.2, 0.95], lh: [0.26, -0.18, 0.28], cl: 1 }], [0.5, { hp: [0, 0.02, 0], hr: [-4, 0, 0], cr: [-16, 0, 0], nr: [-20, 0, 0], rh: [-0.25, 0.66, 0.1], rd: [0.08, 0.98, 0.05], re: [-1, 0, 0.3], lh: [0.46, -0.02, -0.02], ld: [0.1, 0.6, 0.8], cl: 0, lf: [0.16, 0.07, 0.08], rf: [-0.16, 0.07, -0.08] }], [0.8, { cr: [-17, 0, 0], rh: [-0.25, 0.67, 0.1] }], [1, { hp: REST.hp, hr: [0, 0, 0], cr: [0, 0, 0], nr: [0, 0, 0], rh: REST.rh, rd: REST.rd, lh: REST.lh, ld: REST.ld }]]),
  die: seq([[0, {}], [0.18, { hp: [0, -0.06, -0.1], hr: [-10, 0, 3], cr: [-20, 10, 5], nr: [-18, 0, 0], rh: [-0.42, 0, 0.12], rd: [-0.6, 0.1, 0.8], lh: [0.38, 0.05, 0.16], cl: 0.1 }], [0.46, { hp: [0, -0.42, -0.02], hr: [6, 0, 0], cr: [8, 4, 0], nr: [6, 0, 0], rh: [-0.13, 0.06, 0.4], rd: [0.04, -0.93, 0.3], lf: [0.15, 0.07, 0.24], lr: [0, 8, 0], rf: [-0.14, 0.13, -0.38], rr: [72, -4, 0], lh: [0.26, 0.0, 0.3], two: 0.4, cl: 1 }],
    [0.72, { hp: [0, -0.45, 0], hr: [14, 0, 0], cr: [30, 0, 0], nr: [30, 0, 0], rh: [-0.07, 0.1, 0.37], rd: [0, -0.86, 0.5], re: [-1, -0.3, 0], le: [1, -0.3, 0], two: 1 }], [1, { hp: [0, -0.46, 0], cr: [33, 0, 0], nr: [38, 0, 3], rh: [-0.06, 0.11, 0.35] }]], G0),
};
const THRUST = { rd: [0.02, 0.02, 1], two: 1, cl: 1 };
ACT.spear1 = seq([ // step in and drive the point home
  [0, {}], [0.28, { hp: [0, -0.12, -0.1], hr: [2, -34, 0], cr: [2, -44, -2], rh: [-0.36, -0.02, 0.02], re: [-1, 0.2, -0.5], ...THRUST, rr: [0, -40, 0] }], [0.42, { hp: [0, -0.12, 0.06], hr: [6, -4, 0], cr: [6, -2, 0], rh: [-0.24, 0.05, 0.36] }],
  [0.5, { hp: [0, -0.15, 0.2], hr: [10, 22, 0], cr: [14, 34, 2], rh: [-0.05, 0.08, 0.6], lf: [0.14, 0.07, 0.44], rf: [-0.15, 0.1, -0.24], rr: [30, -28, 0] }], [0.64, { rh: [-0.06, 0.07, 0.58] }], [1, { hp: [0, -0.08, 0.04], hr: [4, -10, 0], cr: [6, -8, 0], rh: [-0.26, -0.06, 0.3], rd: [0.05, 0.35, 0.9], two: 0.7, lf: [0.14, 0.07, 0.24], rf: [-0.16, 0.07, -0.24], rr: [8, -38, 0] }]], G0);
ACT.spear2 = seq([ // second thrust from high over the shoulder
  [0, { two: 0.7 }], [0.28, { hp: [0, -0.06, -0.08], hr: [-2, -30, 0], cr: [-8, -40, -6], rh: [-0.34, 0.3, 0.0], ...THRUST, rd: [0.06, -0.12, 1], re: [-1, 0.4, -0.3] }], [0.42, { hr: [4, -4, 0], cr: [4, 0, 0], rh: [-0.24, 0.26, 0.34] }],
  [0.5, { hp: [0, -0.13, 0.18], hr: [10, 20, 0], cr: [18, 32, 4], rh: [-0.04, 0.14, 0.58], rd: [0.03, -0.24, 1], lf: [0.14, 0.07, 0.42], rr: [28, -28, 0] }], [0.64, { rh: [-0.05, 0.12, 0.56] }], [1, { hp: [0, -0.08, 0.04], hr: [4, -10, 0], cr: [6, -8, 0], rh: [-0.26, -0.06, 0.3], rd: [0.05, 0.35, 0.9], lf: [0.14, 0.07, 0.24], rr: [8, -38, 0] }]], G0);
ACT.spear3 = seq([ // leaping lunge with the whole body behind it
  [0, {}], [0.2, { hp: [0, -0.26, -0.14], hr: [8, -38, 0], cr: [10, -48, 0], rh: [-0.38, -0.08, -0.04], ...THRUST, re: [-1, 0.2, -0.5], rr: [10, -44, 0] }], [0.38, { hp: [0, 0.04, 0.02], hr: [4, -14, 0], cr: [2, -18, 0], rh: [-0.3, 0.08, 0.2], lf: [0.13, 0.24, 0.36], lr: [-10, 5, 0], rf: [-0.13, 0.12, -0.3], rr: [42, -15, 0] }],
  [0.5, { hp: [0, -0.24, 0.28], hr: [18, 26, 0], cr: [22, 40, 2], rh: [-0.03, 0.06, 0.64], lf: [0.15, 0.07, 0.56], lr: [0, 6, 0], rf: [-0.16, 0.12, -0.34], rr: [40, -20, 0] }], [0.72, { rh: [-0.04, 0.04, 0.6] }], [1, { hp: [0, -0.1, 0.06], hr: [6, -8, 0], cr: [8, -6, 0], rh: [-0.24, -0.08, 0.32], rd: [0.05, 0.4, 0.9], two: 0.6, lf: [0.14, 0.07, 0.26], rf: [-0.16, 0.07, -0.24], rr: [8, -38, 0] }]], G0);
/** thirty seconds of holding a charge: the weight rolls from foot to foot, faster and with a tremble once it is full */
const strain = (f) => { const K = []; for (let t = 1.45, i = 0; t < 29.8; i++) { K.push([t / 30, f((i % 2 ? 1 : -1) * (t < 3 ? 1 : 0.45))]); t += t < 3 ? 0.5 : 0.13; } return K; };
ACT.charge = seq([[0, {}], [0.008, { hp: [0, -0.16, -0.06], hr: [4, -26, 0], cr: [-10, -34, -4], rh: [-0.24, 0.42, -0.02], rd: [0.02, 0.5, -0.85], re: [-1, 0.3, 0.2], le: [1, 0.3, 0.3], two: 1, cl: 1, lf: [0.16, 0.07, 0.3], rf: [-0.17, 0.07, -0.3], rr: [10, -44, 0] }], [0.036, { hp: [0, -0.26, -0.1], hr: [6, -32, 0], cr: [-16, -42, -6], rh: [-0.24, 0.46, -0.08], rd: [0.02, 0.3, -0.95] }], ...strain((k) => ({ hp: [0.035 * k, -0.27 - 0.03 * k, -0.11 - 0.03 * k], hr: [6 + 2 * k, -34 - 5 * k, 2 * k], cr: [-17 - 5 * k, -44 - 6 * k, -6 + 3 * k], rh: [-0.24 - 0.02 * k, 0.46 + 0.03 * k, -0.09 - 0.04 * k], rd: [0.02 + 0.12 * k, 0.28, -0.95] }))], G0);
ACT.spearcharge = seq([[0, {}], [0.008, { hp: [0, -0.18, -0.1], hr: [6, -36, 0], cr: [6, -46, 0], rh: [-0.38, 0.0, -0.02], ...THRUST, re: [-1, 0.2, -0.5], rr: [10, -44, 0] }], [0.036, { hp: [0, -0.28, -0.18], cr: [10, -54, 0], rh: [-0.4, -0.02, -0.12] }], ...strain((k) => ({ hp: [0.03 * k, -0.29 - 0.03 * k, -0.19 - 0.04 * k], cr: [10 + 4 * k, -56 - 6 * k, 2 * k], rh: [-0.41, -0.02 + 0.03 * k, -0.13 - 0.05 * k] }))], G0);
ACT.flourish = seq([ // idle: lifts the weapon, looks it over and lets it sink again
  [0, {}], [0.22, { hr: [0, -6, 0], cr: [-3, 8, 0], nr: [6, 14, 0], rh: [-0.1, 0.02, 0.42], rd: [0.35, 0.9, 0.15], re: [-1, -0.6, 0], lh: [0.2, -0.12, 0.3], ld: [-0.4, 0.9, 0.2], cl: 0.5 }], [0.42, { nr: [-8, 6, 4], rd: [0.1, 0.98, 0.1], lh: [0.02, 0.22, 0.44], ld: [-0.6, 0.8, 0], cl: 0.15 }],
  [0.62, { nr: [-16, 0, 2], cr: [-5, 6, 0], lh: [0.04, 0.34, 0.42] }], [0.8, { nr: [0, 0, 0], cr: [0, -8, 0], rh: [-0.36, -0.02, 0.24], rd: [-0.6, 0.2, 0.75], lh: [0.3, -0.24, 0.1] }], [1, { rh: REST.rh, rd: REST.rd, re: REST.re, lh: REST.lh, ld: REST.ld, cr: [0, 0, 0], cl: 0.35 }]]);
/** The same swing with both hands on the haft. */
const both = (a) => ({ T: a.T, A: a.A.map((p) => { const q = p.slice(); q[O.two] = q[O.cl] = 1; return q; }) });
ACT.haft1 = both(ACT.attack1); ACT.haft2 = both(ACT.attack2); ACT.haft3 = both(ACT.attack3);
const MOVES = { axe: { attack1: 'haft1', attack3: 'heavy', heavy: 'haft3' }, hammer: { attack1: 'haft1', attack2: 'haft2', attack3: 'heavy' }, spear: { attack1: 'spear1', attack2: 'spear2', attack3: 'haft3', heavy: 'spear3', charge: 'spearcharge' } };
ACT.attack = ACT.attack1; ACT.slam = ACT.heavy; ACT.stagger = ACT.hit; ACT.spawn = ACT.levelup; ACT.roar = ACT.levelup;
const MODE = { land: 0.6, drink: 0.0, cast: 0.15, hit: 0.35, attack1: 0.25, attack2: 0.25, attack3: 0.8, haft1: 0.25, haft2: 0.25, haft3: 0.8, spear1: 0.35, spear2: 0.35, spear3: 0.8, charge: 1, spearcharge: 1, flourish: 0.2, heavy: 0.8, parry: 0.1, nova: 1, dodge: 1, die: 1, mantle: 1, levelup: 1 }; // lower-body ownership while moving
const AIR_UP = mkPose({ hp: [0, 0, 0], hr: [8, -8, 0], cr: [2, -6, 0], rh: [-0.40, -0.1, 0.12], rd: [-0.7, -0.35, 0.5], lh: [0.36, 0.06, 0.24], cl: 0.4, lf: [0.12, 0.38, 0.2], lr: [18, 5, 0], rf: [-0.12, 0.12, -0.22], rr: [52, -5, 0] });
const AIR_DN = mkPose({ hp: [0, 0, 0], hr: [10, 0, 0], cr: [8, 0, 0], nr: [6, 0, 0], rh: [-0.46, 0.1, 0.05], rd: [-0.85, 0.25, 0.4], re: [-1, -0.4, -0.6], lh: [0.46, 0.12, 0.05], ld: [0, 0.4, 1], cl: 0.1, lf: [0.14, 0.22, 0.12], lr: [22, 6, 0], rf: [-0.14, 0.15, -0.1], rr: [34, -10, 0] });
const BLOCK = mkPose({ hp: [0, -0.12, -0.02], hr: [6, -26, 0], cr: [10, 6, 0], rh: [-0.24, 0.06, 0.36], rd: [0.9, 0.42, 0.1], re: [-1, -0.6, 0], lh: [0.24, 0.17, 0.32], ld: [-0.4, 0.9, 0.1], le: [1, -0.7, 0], lw: 0.6, cl: 0.15, lf: [0.15, 0.07, 0.25], lr: [0, 10, 0], rf: [-0.17, 0.07, -0.24], rr: [8, -40, 0] }, G0);
for (const s in ACT) if (!ACT[s].tan) { const { T, A } = ACT[s]; ACT[s].tan = A.map((a, i) => { const m = new Float32Array(NP); if (i && i < A.length - 1) for (let j = 0; j < NP; j++) { const l = (a[j] - A[i - 1][j]) / (T[i] - T[i - 1]), r = (A[i + 1][j] - a[j]) / (T[i + 1] - T[i]); m[j] = l * r <= 0 ? 0 : clamp((A[i + 1][j] - A[i - 1][j]) / (T[i + 1] - T[i - 1]), -3 * min(abs(l), abs(r)), 3 * min(abs(l), abs(r))); } return m; }); }
function sample(act, t, out) { const { T, A, tan } = act; let i = 0; while (i < T.length - 2 && t > T[i + 1]) i++; const h = T[i + 1] - T[i], s = clamp((t - T[i]) / h), s2 = s * s, s3 = s2 * s, a = 2 * s3 - 3 * s2 + 1, b = (s3 - 2 * s2 + s) * h, c = 3 * s2 - 2 * s3, d = (s3 - s2) * h, p = A[i], q = A[i + 1], m = tan[i], n = tan[i + 1]; for (let j = 0; j < NP; j++) out[j] = a * p[j] + b * m[j] + c * q[j] + d * n[j]; }

/* locomotion generator with truly planted stance feet */
const strideOf = (v) => lerp(0.75 + 0.45 * v, 1.55 + 0.232 * v, smoothstep(2.5, 5.5, v));
function footAt(o, i, side, p, v, r, sp, fx, fz) {
  const L = strideOf(v), st = lerp(lerp(0.62, 0.32, r), 0.27, sp), len = st * L, front = len * lerp(0.5, 0.36, r); let x, y = 0, pit;
  if (p < st) { const q = p / st; x = front - q * len; pit = q < 0.18 ? lerp(-20 + 12 * r, 0, q / 0.18) : 58 * pow(smoothstep(0.5, 1, q), 1.3); }
  else { const q = (p - st) / (1 - st), e = q * q * (3 - 2 * q); x = lerp(front - len, front, lerp(q, e, 0.75)); y = lerp(0.1, 0.36 + 0.06 * sp, r) * pow(sin(PI * pow(q, 0.72)), 1.2); pit = q < 0.35 ? lerp(58, 40 + 38 * r, q / 0.35) : lerp(40 + 38 * r, -20 + 12 * r, smoothstep(0.35, 0.95, q)); }
  const a = pit * D, pz = pit > 0 ? 0.13 : -0.05, dz = -pz, dy = 0.07, az = pz + dz * cos(a) + dy * sin(a), ay = -dz * sin(a) + dy * cos(a); // pivot on ball / heel
  o[i] = side * lerp(0.1, 0.06, r) + fx * (x + az); o[i + 1] = y + ay; o[i + 2] = fz * (x + az); o[i + 3] = pit; o[i + 4] = side * lerp(8, 3, r); o[i + 5] = 0;
}
function set3(o, k, x, y, z) { const i = O[k]; o[i] = x; o[i + 1] = y; o[i + 2] = z; }
function locomotion(o, ph, v, dir, sp) {
  const r = smoothstep(2.2, 5.5, v), c = cos(ph * TAU), s = sin(ph * TAU), st = lerp(0.62, 0.32, r), fx = sin(dir), fz = cos(dir);
  footAt(o, O.lf, 1, ph, v, r, sp, fx, fz); footAt(o, O.rf, -1, (ph + 0.5) % 1, v, r, sp, fx, fz);
  const c2 = cos(2 * TAU * (ph - st / 2)), A = lerp(9, 13, r), sw = sin(TAU * (ph - st / 2) + PI / 2);
  set3(o, 'hp', sw * lerp(0.028, 0.012, r), lerp(-0.045 + 0.016 * c2, -0.085 - 0.034 * c2, r), lerp(0, 0.03, r)); const f = max(-0.3, fz);
  set3(o, 'hr', lerp(3, 11 + 5 * sp, r) * f, -A * c + fx * 24 * (fz >= 0 ? 1 : -1), -sw * lerp(4, 5, r) - fx * 4 * r);
  set3(o, 'cr', lerp(2, 8 + 5 * sp, r), A * 1.9 * c - 3 - fx * 24 * (fz >= 0 ? 1 : -1), sw * lerp(4, 6, r)); set3(o, 'nr', 0, 0, 0);
  set3(o, 'lh', lerp(0.285, 0.235 - 0.05 * -c, r), lerp(-0.29, -0.14 - 0.1 * c + 0.02 * s, r), lerp(0.05 - 0.15 * c, 0.05 - 0.27 * c, r)); set3(o, 'ld', -0.4 * (1 - r * 0.3), lerp(0.1, 0.75, r), lerp(1, 0.6, r)); set3(o, 'le', 0.6, -0.2, -1);
  set3(o, 'rh', lerp(-0.31, -0.35, r), lerp(-0.28, -0.24 + 0.03 * c, r), lerp(0.05 + 0.1 * c, -0.06 + 0.13 * c, r)); set3(o, 'rd', lerp(-0.34, -0.8, r), lerp(-0.45, -0.3 + 0.08 * c2, r), lerp(0.8, -0.28 + 0.12 * c, r)); set3(o, 're', -0.7, -0.1, -1);
  o[O.two] = 0; o[O.cl] = lerp(0.4, 0.8, r); o[O.cr2] = 1; o[O.lw] = 0; set3(o, 'br', 0, 0, 0); set3(o, 'bp', 0, 0, 0);
}
function idlePose(o, t) { o.set(IDLE); const b = sin(t * 1.5), b2 = sin(t * 1.5 - 0.6), w = sin(t * 0.43); o[O.hp] += 0.012 * w - 0.018; o[O.hp + 1] += 0.004 * b; o[O.hr + 1] += 1.5 * w; o[O.hr + 2] += 1.4 + 0.8 * w; o[O.cr] += -1.2 * b; o[O.cr + 1] -= 1.5 * w; o[O.cr + 2] -= 1.2 + 0.8 * w; o[O.nr + 1] += 5 * sin(t * 0.31); o[O.nr] += 1.2 * b2; o[O.rh + 1] += 0.007 * b2; o[O.lh + 1] += 0.007 * b2; o[O.rd + 1] += 0.02 * b2; o[O.lh] += 0.004 * b; o[O.rh] -= 0.004 * b; }
const IDLE = mkPose({ hr: [0, -10, 0], cr: [0, 6, 0], rh: [-0.33, -0.275, 0.05], rd: [-0.42, -0.62, 0.66], lh: [0.315, -0.28, 0.06], lf: [0.13, 0.07, 0.1], rf: [-0.14, 0.07, -0.07], lr: [0, 12, 0], rr: [0, -30, 0] });
function climbPose(o, ph) { // hands & feet hold while the body rises, then reach
  o.set(CLIMB); const lim = (p) => { p = ((p % 1) + 1) % 1; if (p < 0.62) return [lerp(1, 0, p / 0.62), 0]; const q = (p - 0.62) / 0.38; return [smoothstep(0, 1, q), sin(q * PI)]; };
  const [a, al] = lim(ph), [b, bl] = lim(ph + 0.5), R = 0.62, s = sin(ph * TAU);
  set3(o, 'lh', 0.2 + 0.03 * al, -0.02 + R * a, 0.34 - 0.11 * al); set3(o, 'rh', -0.2 - 0.03 * bl, -0.02 + R * b, 0.34 - 0.11 * bl);
  set3(o, 'lf', 0.16, 0.1 + 0.5 * b, 0.24 - 0.12 * bl); set3(o, 'rf', -0.16, 0.1 + 0.5 * a, 0.24 - 0.12 * al); o[O.lr] = -6 + 30 * bl; o[O.rr] = -6 + 30 * al;
  set3(o, 'hp', 0.035 * s, -0.02, -0.05); set3(o, 'hr', 4, 8 * s, 6 * s); set3(o, 'cr', 6, -14 * s, -8 * s); set3(o, 'nr', -16, 0, 0); o[O.cl] = 0.75 - 0.6 * al; o[O.cr2] = 0.75 - 0.6 * bl;
}
const CLIMB = mkPose({ ld: [-0.95, 0.2, 0], rd: [0.95, 0.2, 0], le: [1, -0.9, -0.3], re: [-1, -0.9, -0.3] });

/* ------------------------------------------------------------------- cape */
class Cape {
  constructor(mat) {
    this.nx = 11; this.ny = 15; const n = this.nx * this.ny; this.p = new Float32Array(n * 3); this.o = new Float32Array(n * 3); this.len = 1.13; this.first = true; this.t = 0; this.acc = 0;
    this.rx = 25; this.ry = 37; const rn = this.rx * this.ry; const g = this.geo = new THREE.BufferGeometry(); this.pos = new Float32Array(rn * 3); this.nor = new Float32Array(rn * 3); const uv = new Float32Array(rn * 2), ix = [];
    for (let j = 0; j < this.ry; j++) for (let i = 0; i < this.rx; i++) { const k = j * this.rx + i; uv[k * 2] = i / (this.rx - 1); uv[k * 2 + 1] = 1 - j / (this.ry - 1); if (i < this.rx - 1 && j < this.ry - 1) ix.push(k, k + this.rx, k + 1, k + 1, k + this.rx, k + this.rx + 1); }
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(ix); g.boundingSphere = new THREE.Sphere(V(0, 1, 0), 3);
    this.mesh = new THREE.Mesh(g, mat); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    const cw = (n, r) => { const A = []; for (let i = 0; i < r; i++) { const x = i / (r - 1) * (n - 1), k = min(n - 2, Math.floor(x)), t = x - k, a = -0.5 * t * t * t + t * t - 0.5 * t, b = 1.5 * t * t * t - 2.5 * t * t + 1, c = -1.5 * t * t * t + 2 * t * t + 0.5 * t, d = 0.5 * t * t * t - 0.5 * t * t; A.push([max(0, k - 1), k, k + 1, min(n - 1, k + 2), a, b, c, d]); } return A; };
    this.wx = cw(this.nx, this.rx); this.wy = cw(this.ny, this.ry); this.tmp = new Float32Array(this.rx * this.ny * 3); this.cols = []; this.inv = new THREE.Matrix4(); this.last = V(); this.v = V(); this.imp = V();
    this.pin = []; for (let i = 0; i < this.nx; i++) { const u = i / (this.nx - 1) * 2 - 1, a = u * 1.38; this.pin.push(V(0.192 * sin(a) * (0.9 + 0.1 * abs(u)), 0.212 + 0.012 * abs(u) - 0.02 * gau(u, 0.4), -0.128 * cos(a) - 0.022 - 0.017 * cos(u * 13.5) * (1 - u * u * 0.6))); }
  }
  reset() { this.first = true; }
  // spheres: [bone, x,y,z, r]
  update(dt, root, chest, cols) {
    const { nx, ny, p, o } = this, me = chest.matrixWorld, rp = this.v.setFromMatrixPosition(root.matrixWorld), w = this.width;
    if (!this.first && rp.distanceToSquared(this.last) > 4) this.first = true; this.last.copy(rp); const q = this.q || (this.q = V());
    if (this.first) { for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = this.pin[i], k = (j * nx + i) * 3, t = j / (ny - 1); q.set(a.x * (1 + 0.85 * t), a.y, a.z - 0.02 * sin(i * 2.3) * t - 0.10 * smoothstep(0, 0.35, t) - 0.10 * t).applyMatrix4(me); q.y -= t * this.len * 0.97; p[k] = o[k] = q.x; p[k + 1] = o[k + 1] = q.y; p[k + 2] = o[k + 2] = q.z; } this.first = false; this.acc = 0.034; }
    this.acc = min(this.acc + dt, 0.05); const h = 1 / 60, gy = rp.y + 0.025; let it = 0;
    while (this.acc >= h && it++ < 3) {
      this.acc -= h; this.t += h; const T = this.t, m = root.matrixWorld.elements, bx = -m[8], bz = -m[10], g0 = 0.5 + 0.5 * sin(T * 0.7) * sin(T * 1.9 + 1);
      for (let j = 1; j < ny; j++) for (let i = 0; i < nx; i++) { const k = (j * nx + i) * 3, t = j / ny, wv = (sin(T * 2.6 + i * 0.75 + j * 0.5) + 0.6 * sin(T * 4.3 - i * 0.9 + j * 0.35)) * (0.5 + g0) * 1.1 * t, wb = 0.9 + g0 * 1.3; const ax = bx * wb + wv * bx, az = bz * wb + wv * bz; for (let c = 0; c < 3; c++) { const x = p[k + c], ac = c === 1 ? -9.5 : c ? az : ax; let d = (x - o[k + c]) * 0.972; d = d > 0.3 ? 0.3 : d < -0.3 ? -0.3 : d; p[k + c] = x + d + ac * h * h; o[k + c] = x; } }
      for (let i = 0; i < nx; i++) { q.copy(this.pin[i]).applyMatrix4(me); p[i * 3] = q.x; p[i * 3 + 1] = q.y; p[i * 3 + 2] = q.z; o[i * 3] = q.x; o[i * 3 + 1] = q.y; o[i * 3 + 2] = q.z; }
      const dy = this.len / (ny - 1);
      const con = (a, b, L, soft) => { a *= 3; b *= 3; const X = p[b] - p[a], Y = p[b + 1] - p[a + 1], Z = p[b + 2] - p[a + 2], d = sqrt(X * X + Y * Y + Z * Z) || 1e-6, f = (d - L) / d * soft, pa = a < nx * 3 ? 0 : 0.5, pb = pa ? 0.5 : 1; p[a] += X * f * pa; p[a + 1] += Y * f * pa; p[a + 2] += Z * f * pa; p[b] -= X * f * pb; p[b + 1] -= Y * f * pb; p[b + 2] -= Z * f * pb; };
      for (let n = 0; n < 5; n++) {
        for (let j = 1; j < ny; j++) { const L = 0.056 * (1 + 1.05 * j / ny); for (let i = 0; i < nx; i++) { const k = j * nx + i; con(k - nx, k, dy, 1); if (i) con(k - 1, k, L, 0.6); if (i && j > 0) { con(k - nx - 1, k, sqrt(L * L + dy * dy), 0.25); con(k - nx, k - 1, sqrt(L * L + dy * dy), 0.25); } if (j > 1) con(k - 2 * nx, k, dy * 2, 0.12); } }
        if (n === 2 || n === 4) for (let k = nx * 3; k < p.length; k += 3) { for (let c = 0; c < cols.length; c++) { const s = cols[c], X = p[k] - s.x, Y = p[k + 1] - s.y, Z = p[k + 2] - s.z, d2 = X * X + Y * Y + Z * Z; if (d2 < s.r * s.r) { const f = s.r / (sqrt(d2) || 1e-6); p[k] = s.x + X * f; p[k + 1] = s.y + Y * f; p[k + 2] = s.z + Z * f; } } if (p[k + 1] < gy) p[k + 1] = gy; }
      }
    }
    this.inv.copy(this.mesh.matrixWorld).invert(); const e = this.inv.elements, { tmp, rx, ry, pos, nor } = this;
    for (let j = 0; j < ny; j++) for (let i = 0; i < rx; i++) { const W = this.wx[i], k = (j * rx + i) * 3, a = (j * nx + W[0]) * 3, b = (j * nx + W[1]) * 3, c = (j * nx + W[2]) * 3, d = (j * nx + W[3]) * 3; for (let n = 0; n < 3; n++) tmp[k + n] = p[a + n] * W[4] + p[b + n] * W[5] + p[c + n] * W[6] + p[d + n] * W[7]; }
    for (let j = 0; j < ry; j++) { const W = this.wy[j]; for (let i = 0; i < rx; i++) { const k = (j * rx + i) * 3, a = (W[0] * rx + i) * 3, b = (W[1] * rx + i) * 3, c = (W[2] * rx + i) * 3, d = (W[3] * rx + i) * 3; const x = tmp[a] * W[4] + tmp[b] * W[5] + tmp[c] * W[6] + tmp[d] * W[7], y = tmp[a + 1] * W[4] + tmp[b + 1] * W[5] + tmp[c + 1] * W[6] + tmp[d + 1] * W[7], z = tmp[a + 2] * W[4] + tmp[b + 2] * W[5] + tmp[c + 2] * W[6] + tmp[d + 2] * W[7]; pos[k] = e[0] * x + e[4] * y + e[8] * z + e[12]; pos[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; pos[k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; } }
    for (let j = 0; j < ry; j++) for (let i = 0; i < rx; i++) { const k = (j * rx + i) * 3, l = (j * rx + max(0, i - 1)) * 3, r = (j * rx + min(rx - 1, i + 1)) * 3, u = (max(0, j - 1) * rx + i) * 3, d = (min(ry - 1, j + 1) * rx + i) * 3; const ax = pos[r] - pos[l], ay = pos[r + 1] - pos[l + 1], az = pos[r + 2] - pos[l + 2], bx = pos[d] - pos[u], by = pos[d + 1] - pos[u + 1], bz = pos[d + 2] - pos[u + 2]; const X = by * az - bz * ay, Y = bz * ax - bx * az, Z = bx * ay - by * ax, L = 1 / (sqrt(X * X + Y * Y + Z * Z) || 1); nor[k] = X * L; nor[k + 1] = Y * L; nor[k + 2] = Z * L; }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.normal.needsUpdate = true;
  }
}

/* ------------------------------------------------------------------- hero */
let KB = null; const KW = {}, GEO = {};
export function createHero(G = {}) {
  TEX = TEX || { ...buildAtlas(), cape: buildCapeTex() }; KB = KB || modelBody();
  const geo = (k, t) => GEO[k + t] || (GEO[k + t] = (k === 'body' ? KB : (KW[k] ??= MAKERS[k]())).build(t));
  const object = new THREE.Group(); object.name = 'LumenWarden';
  const U = { uTime: { value: 0 }, uGlow: { value: 1 }, uFlash: { value: 0 }, uDissolve: { value: 0 }, uRainbow: { value: 0 }, uTier: { value: 0 }, uBoost: { value: 0 }, uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uMetal: { value: new THREE.Color() }, uTrim: { value: new THREE.Color() }, uCloth: { value: new THREE.Color() } };
  const UW = { ...U, uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uMetal: { value: new THREE.Color() }, uRainbow: { value: 0 } }, wmat = armorMaterial(UW, TEX); // the weapon can burn in a light of its own
  const mat = armorMaterial(U, TEX), cmat = capeMaterial(U, TEX.cape);
  const B = {}, bones = BN.map((n) => { const b = new THREE.Bone(); b.name = n; const [p, x, y, z] = BONES[n]; if (p) { const q = BONES[p]; b.position.set(x - q[1], y - q[2], z - q[3]); B[p].add(b); } B[n] = b; return b; });
  object.add(B.body); object.updateMatrixWorld(true);
  const regalia = createRegalia(B), skel = new THREE.Skeleton(bones); const mk = (g) => { const m = new THREE.SkinnedMesh(g, mat); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; object.add(m); m.bind(skel, new THREE.Matrix4()); return m; };
  const mBody = mk(geo('body', 0)), mSword = mk(geo('sword', 0)); mSword.material = wmat; const aura = makeAura(), ice = new THREE.Group(), iceMat = new THREE.MeshStandardMaterial({ color: 0xcdeeff, roughness: 0.08, metalness: 0.1, emissive: 0x4fb4ff, emissiveIntensity: 0.7, transparent: true, opacity: 0.85 }); for (const g of shardGeo()) { const m = new THREE.Mesh(g, iceMat); m.userData.z = g.userData.z; ice.add(m); } ice.visible = false; const cape = new Cape(cmat); object.add(cape.mesh);
  const weaponBase = new THREE.Object3D(), weaponTip = new THREE.Object3D(), muzzle = new THREE.Object3D(); weaponBase.position.z = GRD + 0.12; weaponTip.position.z = GRD + BLADE[0][0]; B.sword.add(weaponBase, weaponTip, aura, ice); muzzle.position.set(-0.05, -0.08, 0); B.handL.add(muzzle);

  const S0 = { speed: 0, target: 0, dir: 0, phase: 0, t: 0, air: 0, climb: 0, block: 0, sprint: 0, vy: 0, act: null, at: 0, ad: 1, aw: 0, skin: 'aurora', armor: 0, weapon: 0, kind: 'sword', element: null, glow: 1, flash: 0, boost: 0, roll: 0, spin: 0, stowed: false, sw: 1, dying: false, landK: 0, turn: 0, lastYaw: null };
  const pose = { grounded: true, vy: 0, climbing: false, climbPhase: 0, blocking: false, sprinting: false };
  const P = new Float32Array(NP), Q = new Float32Array(NP), R = new Float32Array(NP), PREV = new Float32Array(NP); let prevW = 0;
  const mix = (a, b, w, i0 = 0, i1 = NP) => { if (w <= 0) return; for (let i = i0; i < i1; i++) a[i] += (b[i] - a[i]) * w; };
  const target = { a: new THREE.Color(SKINS.aurora.a), b: new THREE.Color(SKINS.aurora.b), m: new THREE.Color(SKINS.aurora.metal), c: new THREE.Color(SKINS.aurora.cloth), t: new THREE.Color(), r: 0 };
  let snap = true;
  const applyTrim = () => { target.t.set(TIER_TRIM[S0.armor]).lerp(new THREE.Color(SKINS[S0.skin].trim), 0.6); };

  /* --- IK --- */
  const E = new THREE.Euler(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), qH = new THREE.Quaternion(), qC = new THREE.Quaternion(), M4 = new THREE.Matrix4();
  const a1 = V(), a2 = V(), a3 = V(), a4 = V(), a5 = V(), a6 = V(), xA = V(), yA = V(), zA = V(), fore = V(), hp = V(), bd = V(), pole = V(), tgt = V(), gp = V();
  const eul = (b, i, k = 1, order = 'YXZ') => b.quaternion.setFromEuler(E.set(P[i] * D * k, P[i + 1] * D * k, P[i + 2] * D * k, order));
  const basis = (y, z, out) => { yA.copy(y).normalize(); zA.copy(z).addScaledVector(yA, -z.dot(yA)); if (zA.lengthSq() < 1e-8) zA.set(0, 0, 1); zA.normalize(); xA.crossVectors(yA, zA); M4.makeBasis(xA, yA, zA); return out.setFromRotationMatrix(M4); };
  // returns fore direction in parent space; sg +1: elbow (folds forward), -1: knee
  function limb(root, upper, lower, t, pl, l1, l2, sg) {
    a1.copy(t).sub(root); let d = a1.length(); const mx = (l1 + l2) * 0.9985; if (d > mx) { a1.multiplyScalar(mx / d); d = mx; } if (d < 0.12) { a1.setLength(0.12); d = 0.12; }
    a2.copy(a1).divideScalar(d); const ca = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), sa = sqrt(1 - ca * ca);
    a3.copy(pl).addScaledVector(a2, -pl.dot(a2)); if (a3.lengthSq() < 1e-6) a3.set(0, 0, -sg); a3.normalize();
    a4.copy(a2).multiplyScalar(ca).addScaledVector(a3, sa); // upper dir
    fore.copy(a1).addScaledVector(a4, -l1).normalize(); a5.copy(a4).negate(); a6.copy(a3).multiplyScalar(-sg);
    basis(a5, a6, upper.quaternion); const th = Math.acos(clamp(a4.dot(fore), -1, 1)); lower.quaternion.setFromAxisAngle(xAxis, -sg * th); return th;
  }
  const xAxis = V(1, 0, 0), yAxis = V(0, 1, 0);
  function armSolve(q, s, hi, di, ei, wrist, overrideT) {
    const cl = B['clav' + q], arm = B['arm' + q], el = B['el' + q], hand = B['hand' + q]; tgt.set(P[hi], P[hi + 1], P[hi + 2]); if (overrideT) tgt.copy(overrideT);
    const up = clamp((tgt.y + 0.05) / 0.6), fw = clamp(tgt.z / 0.5, -0.5, 1), ac = clamp((-s * tgt.x + 0.1) / 0.4); cl.quaternion.setFromEuler(E.set(0, -s * (fw * 10 + ac * 10) * D, s * up * 24 * D));
    q2.copy(cl.quaternion).invert(); tgt.sub(cl.position).applyQuaternion(q2); pole.set(P[ei], P[ei + 1], P[ei + 2]).applyQuaternion(q2); bd.set(P[di], P[di + 1], P[di + 2]).normalize().applyQuaternion(q2);
    const th = limb(arm.position, arm, el, tgt, pole, UA, FA, 1);
    // hand: +Z = blade/thumb direction, -Y follows the forearm
    a1.copy(fore); const dd = a1.dot(bd); if (abs(dd) > 0.9) a1.addScaledVector(pole.normalize(), (abs(dd) - 0.9) * 6); zA.copy(bd); yA.copy(a1).addScaledVector(bd, -a1.dot(bd)).negate().normalize(); xA.crossVectors(yA, zA); M4.makeBasis(xA, yA, zA); q1.setFromRotationMatrix(M4); if (wrist) q1.multiply(q2.setFromAxisAngle(a2.set(0, 0, 1), s * wrist * 78 * D));
    qC.copy(arm.quaternion).multiply(el.quaternion).invert(); hand.quaternion.copy(qC).multiply(q1);
    const h = hand.quaternion; let tw = 2 * Math.atan2(h.y, h.w); if (tw > PI) tw -= TAU; if (tw < -PI) tw += TAU; const k = Math.hypot(h.y, h.w); B['tw' + q].quaternion.setFromAxisAngle(yAxis, tw * 0.72 * clamp(k * 1.5));
    B['elm' + q].quaternion.setFromAxisAngle(xAxis, -th * 0.5);
    // pauldron swings up with the arm but never tips behind the shoulder when the arm goes overhead
    a2.set(0, -1, 0).applyQuaternion(arm.quaternion); const el0 = Math.acos(clamp(-a2.y, -1, 1)); a2.x += s * (0.05 + 1.3 * smoothstep(1.4, 2.6, el0)); a2.y = 0; a2.normalize();
    B['paul' + q].quaternion.setFromAxisAngle(a3.set(-a2.z, 0, a2.x), min(el0 * 0.5, 1.02));
  }
  function apply(roll, spin) {
    // body: rolls pivot around a tucked centre
    const body = B.body, piv = 0.5; q1.setFromEuler(E.set(P[O.br] * D + roll, P[O.br + 1] * D + spin, P[O.br + 2] * D, 'YXZ')); body.quaternion.copy(q1); a1.set(0, roll ? piv : 0, 0); a2.copy(a1).applyQuaternion(q1); body.position.set(P[O.bp], P[O.bp + 1], P[O.bp + 2]).add(a1).sub(a2); if (roll) body.position.y -= 0.09 * sin(clamp(abs(roll) / TAU) * PI);
    const hips = B.hips; eul(hips, O.hr); hips.position.set(P[O.hp], 0.96 + P[O.hp + 1], P[O.hp + 2]); eul(B.spine, O.cr, 0.45); eul(B.chest, O.cr, 0.55);
    // gaze stays forward while the torso twists
    const ty = P[O.hr + 1] + P[O.cr + 1], tp = P[O.hr] + P[O.cr], tr = P[O.hr + 2] + P[O.cr + 2]; const hy = clamp(P[O.nr + 1] - ty * 0.8, -68, 68), hpt = clamp(P[O.nr] - tp * 0.62, -45, 45), hr = P[O.nr + 2] - tr * 0.6;
    B.neck.quaternion.setFromEuler(E.set(hpt * 0.45 * D, hy * 0.45 * D, hr * 0.4 * D, 'YXZ')); B.head.quaternion.setFromEuler(E.set(hpt * 0.55 * D, hy * 0.55 * D, hr * 0.6 * D, 'YXZ'));
    // legs
    qH.copy(hips.quaternion).invert();
    for (const [q, s, fi, ri] of LEGS) {
      const th = B['th' + q], kn = B['kn' + q], ft = B['ft' + q]; const yaw = P[ri + 1] * D; hp.copy(hips.position); tgt.set(P[fi], P[fi + 1], P[fi + 2]).sub(hp).applyQuaternion(qH); pole.set(sin(yaw) * 0.8 + s * 0.10, 0.05, cos(yaw) * 1).applyQuaternion(qH);
      const t = limb(th.position, th, kn, tgt, pole, TH, SHN, -1); B['knm' + q].quaternion.setFromAxisAngle(xAxis, t * 0.5);
      q1.setFromEuler(E.set(P[ri] * D, yaw, P[ri + 2] * D, 'YXZ')); ft.quaternion.copy(hips.quaternion).multiply(th.quaternion).multiply(kn.quaternion).invert().multiply(q1);
      a1.set(0, -1, 0).applyQuaternion(th.quaternion); const pt = Math.atan2(a1.z, max(0.05, -a1.y)), ab = Math.atan2(a1.x, max(0.2, -a1.y)); LP[s > 0 ? 0 : 1] = pt; B['tas' + q].quaternion.setFromEuler(E.set(-clamp(pt * 0.72, -0.45, 1.35), 0, clamp(ab * 0.7, -0.5, 0.5)));
    }
    B.tabF.quaternion.setFromAxisAngle(xAxis, -clamp(max(LP[0], LP[1]) * 0.95, -0.02, 1.4)); B.tabB.quaternion.setFromAxisAngle(xAxis, clamp(max(-LP[0], -LP[1]) * 0.95, -0.02, 1.2));
    // arms
    armSolve('R', -1, O.rh, O.rd, O.re, 0, null);
    const two = P[O.two]; let ov = null;
    if (two > 0.01) { // off hand onto the grip behind the sword hand (all in chest space)
      a1.set(0.03, -0.066, -0.095).applyQuaternion(B.handR.quaternion).add(B.handR.position).applyQuaternion(B.elR.quaternion).add(B.elR.position).applyQuaternion(B.armR.quaternion).add(B.armR.position).applyQuaternion(B.clavR.quaternion).add(B.clavR.position); gp.copy(a1);
      bd.set(P[O.rd], P[O.rd + 1], P[O.rd + 2]).normalize(); a2.copy(gp).sub(a3.set(0.198, 0.175, 0)).normalize(); yA.copy(a2).addScaledVector(bd, -a2.dot(bd)).negate().normalize(); xA.crossVectors(yA, bd); gp.addScaledVector(xA, 0.03).addScaledVector(yA, 0.066);
      a5.set(P[O.lh], P[O.lh + 1], P[O.lh + 2]).lerp(gp, two); ovT.copy(a5); ov = ovT; for (let i = 0; i < 3; i++) P[O.ld + i] = lerp(P[O.ld + i], P[O.rd + i], two);
    }
    armSolve('L', 1, O.lh, O.ld, O.le, P[O.lw], ov);
    const curl = (q, s, c) => { B['fa' + q].quaternion.setFromAxisAngle(a1.set(0, 0, 1), -s * c * 80 * D); B['fb' + q].quaternion.setFromAxisAngle(a1, -s * c * 104 * D); }; curl('L', 1, P[O.cl]); curl('R', -1, P[O.cr2]);
  }
  const LEGS = [['L', 1, O.lf, O.lr], ['R', -1, O.rf, O.rr]], LP = [0, 0], ovT = V();
  const COLS = [['hips', 0, -0.03, -0.07, 0.15], ['hips', 0, 0.0, -0.0, 0.158], ['hips', 0.07, 0.02, -0.01, 0.145], ['hips', -0.07, 0.02, -0.01, 0.145], ['spine', 0, 0.07, 0.0, 0.142], ['chest', 0.07, 0.05, -0.0, 0.15], ['chest', -0.07, 0.05, 0.0, 0.15], ['chest', 0, 0.12, 0.0, 0.158]];
  for (const q of ['L', 'R']) COLS.push(['th' + q, 0, -0.1, 0, 0.125], ['th' + q, 0, -0.22, 0, 0.115], ['th' + q, 0, -0.34, 0, 0.1], ['kn' + q, 0, 0, 0, 0.1], ['kn' + q, 0, -0.13, -0.015, 0.095], ['kn' + q, 0, -0.27, 0, 0.08], ['tas' + q, 0, -0.07, -0.075, 0.12], ['paul' + q, 0, -0.02, 0, 0.115], ['arm' + q, 0, -0.15, 0, 0.085], ['el' + q, 0, 0, 0, 0.08], ['el' + q, 0, -0.14, 0, 0.065]);
  const cols = COLS.map((c) => ({ b: B[c[0]], l: V(c[1], c[2], c[3]), x: 0, y: 0, z: 0, r: c[4] }));

  function stow(b) { if (b === S0.stowed) return; S0.stowed = b; S0.sw = 0; if (b) { B.chest.add(B.sword); B.sword.position.set(-0.14, 0.27, -0.2); B.sword.quaternion.setFromRotationMatrix(M4.makeBasis(a1.set(0.05, 0, -1).normalize(), a2.set(0.86, 0.5, 0).normalize(), a3.set(0.5, -0.86, 0).normalize())); a3.set(0.52, -0.85, 0).normalize(); xA.set(0, 0, -1); yA.crossVectors(a3, xA).normalize(); B.sword.quaternion.setFromRotationMatrix(M4.makeBasis(xA, yA, a3)); } else { B.handR.add(B.sword); const p = BONES.sword, q = BONES.handR; B.sword.position.set(p[1] - q[1], p[2] - q[2], p[3] - q[3]); B.sword.quaternion.identity(); } }

  const api = {
    object, height: 1.86, radius: 0.4, muzzle, weaponBase, weaponTip, bones: B, uniforms: U, meshes: { body: mBody, sword: mSword, cape: cape.mesh },
    play(action, duration = 0.6) {
      action = MOVES[S0.kind]?.[action] || action; const a = ACT[action] || ACT.attack1; if (S0.act) { PREV.set(R); prevW = S0.aw; } else prevW = 0;
      S0.act = a; S0.name = ACT[action] ? action : 'attack1'; S0.at = 0; S0.ad = max(0.05, duration); S0.fade = 0; S0.xf = 0; S0.dying = action === 'die'; if (action === 'levelup' || action === 'nova' || action === 'cast' || action === 'heavy' || /charge/.test(action)) S0.boostT = /charge/.test(action) ? 30 : action === 'levelup' ? 1.6 : 0.9; else if (S0.boostT > 2) S0.boostT = 0.5; S0.spin = 0; S0.roll = 0;
    },
    stop() { S0.act = null; S0.aw = 0; S0.dying = false; },
    setLocomotion(speed, dir = 0) { S0.target = abs(speed); S0.dirT = speed < 0 ? PI + dir : dir; },
    setPose(o) { Object.assign(pose, o); },
    setSkin(id) { const s = SKINS[id] || SKINS.aurora; S0.skin = SKINS[id] ? id : 'aurora'; regalia.set(S0.skin); target.a.set(s.a); target.b.set(s.b); target.m.set(s.metal); target.c.set(s.cloth); target.r = s.rainbow; applyTrim(); },
    setArmorTier(t) { S0.armor = clamp(t | 0, 0, 4); mBody.geometry = geo('body', S0.armor); U.uTier.value = S0.armor; applyTrim(); },
    /** tier 0..4, kind 'sword' | 'axe' | 'spear' | 'hammer', element null | 'fire' | 'ice' | 'lightning' */
    setWeaponTier(t, kind = 'sword', element = null) {
      S0.weapon = clamp(t | 0, 0, 4); S0.kind = MAKERS[kind] ? kind : 'sword'; S0.element = AURA_COLOR[element] ? element : null; mSword.geometry = geo(S0.kind, S0.weapon);
      const [z0, z1, w] = reachOf(S0.kind, S0.weapon); weaponBase.position.z = z0; weaponTip.position.z = z1; const u = aura.material.uniforms, lo = z0 - 0.06; aura.position.z = lo; aura.scale.set(w, w, z1 - lo + 0.14);
      if (S0.element) { u.uMode.value = { fire: 0, ice: 1, lightning: 2 }[S0.element]; u.uC.value.set(AURA_COLOR[S0.element][0]); }
      ice.children.forEach((m) => { m.position.set(0, 0, lerp(lo, z1, m.userData.z)); if (S0.kind === 'axe' || S0.kind === 'hammer') m.position.y = (m.userData.z - 0.5) * w * 1.1; });
    },
    setGlow(k) { S0.glow = clamp(k, 0, 1.5); }, hitFlash() { S0.flash = 1; }, setDissolve(k) { U.uDissolve.value = clamp(k); const v = k < 0.995; mBody.visible = mSword.visible = cape.mesh.visible = v; mBody.castShadow = mSword.castShadow = cape.mesh.castShadow = k < 0.5; },
    preview() { S0.target = 0; Object.assign(pose, { grounded: true, vy: 0, climbing: false, blocking: false }); return api; },
    resetCape() { cape.reset(); },
    update(dt) {
      dt = min(dt, 0.1); S0.t += dt; U.uTime.value = (U.uTime.value + dt) % 1000;
      const k = snap ? 1 : 1 - exp(-7 * dt); U.uA.value.lerp(target.a, k); U.uB.value.lerp(target.b, k); U.uMetal.value.lerp(target.m, k); U.uTrim.value.lerp(target.t, k); U.uCloth.value.lerp(target.c, k);
      { const c = AURA_COLOR[S0.element]; UW.uRainbow.value = c ? 0 : U.uRainbow.value; if (c) { UW.uA.value.set(c[0]); UW.uB.value.set(c[1]); UW.uMetal.value.set(c[2]); } else { UW.uA.value.copy(U.uA.value); UW.uB.value.copy(U.uB.value); UW.uMetal.value.copy(U.uMetal.value); }
        aura.visible = !!c && mSword.visible && U.uDissolve.value < 0.1; ice.visible = aura.visible && S0.element === 'ice'; aura.material.uniforms.uT.value = S0.t; } U.uRainbow.value = lerp(U.uRainbow.value, target.r, k); snap = false;
      S0.flash = max(0, S0.flash - dt * 6); U.uFlash.value = S0.flash * S0.flash; S0.boostT = max(0, (S0.boostT || 0) - dt); S0.boost = damp(S0.boost, S0.boostT > 0 ? 0.35 : pose.blocking ? 0.15 : 0, 8, dt); U.uBoost.value = S0.boost; U.uGlow.value = damp(U.uGlow.value, S0.glow * (S0.dying ? 0.45 : 1), 5, dt);
      // locomotion
      S0.speed = damp(S0.speed, S0.target, 11, dt); const v = S0.speed; let dd = (S0.dirT || 0) - S0.dir; dd = Math.atan2(sin(dd), cos(dd)); S0.dir += dd * (1 - exp(-10 * dt)); if (v < 0.15) S0.dir = S0.dirT || 0; S0.phase = (S0.phase + dt * v / strideOf(v)) % 1; S0.sprint = damp(S0.sprint, max(pose.sprinting ? 0.7 : 0, smoothstep(7, 9, v)), 8, dt);
      const mv = smoothstep(0.12, 1.1, v); idlePose(P, S0.t); if (mv > 0) { locomotion(Q, S0.phase, max(v, 0.5), S0.dir, S0.sprint * smoothstep(5, 7, v)); mix(P, Q, mv); }
      S0.block = damp(S0.block, pose.blocking ? 1 : 0, 16, dt); if (S0.block > 0.005) { const m = 1 - mv; mix(P, BLOCK, S0.block, 6, LOW0); mix(P, BLOCK, S0.block * m, 0, 6); mix(P, BLOCK, S0.block * m, LOW0); }
      S0.air = damp(S0.air, pose.grounded || pose.climbing ? 0 : 1, pose.grounded ? 20 : 13, dt); if (S0.air > 0.005) { S0.vy = damp(S0.vy, pose.vy || 0, 14, dt); const f = smoothstep(2.5, -5, S0.vy); Q.set(AIR_UP); mix(Q, AIR_DN, f); const w = sin(S0.t * 9) * f; Q[O.lh + 1] += 0.03 * w; Q[O.rh + 1] -= 0.025 * w; Q[O.lf + 2] += 0.04 * w; Q[O.rf + 2] -= 0.04 * w; mix(P, Q, S0.air); } else S0.vy = 0;
      S0.climb = damp(S0.climb, pose.climbing ? 1 : 0, 14, dt); if (S0.climb > 0.005) { climbPose(Q, pose.climbPhase || 0); mix(P, Q, S0.climb); }
      // one-shots
      let roll = 0, spin = 0;
      if (S0.act) {
        S0.at += dt / S0.ad; S0.xf += dt; const t = min(1, S0.at), inT = clamp(0.16 * S0.ad, 0.05, 0.12); sample(S0.act, t, R);
        if (S0.name === 'attack3' || S0.name === 'haft3') { spin = R[O.br + 1] * D; R[O.br + 1] = 0; } if (S0.name === 'dodge') roll = TAU * smoothstep(0.06, 0.86, t);
        if (prevW > 0) { const w = 1 - smoothstep(0, inT * 1.4, S0.xf); if (w > 0) mix(R, PREV, w); S0.aw = max(prevW, smoothstep(0, inT, S0.xf)); } else S0.aw = smoothstep(0, inT, S0.xf);
        if (S0.at >= 1 && !S0.dying) { S0.fade += dt; S0.aw = 1 - smoothstep(0, 0.2, S0.fade); if (S0.fade >= 0.2) S0.act = null; }
        const own = lerp(MODE[S0.name] ?? 0.5, 1, 1 - smoothstep(0.6, 2.2, v)), low = max(own, 0) * (1 - S0.air * (own < 1 ? 1 : 0.35)), full = S0.aw; mix(P, R, full, O.cr, LOW0); mix(P, R, full * lerp(0.45, 1, low), 0, O.cr); mix(P, R, full * low, LOW0);
      }
      apply(roll, spin); stow(pose.climbing || (S0.act && S0.name === 'mantle' && S0.at < 0.75)); S0.sw = min(1, S0.sw + dt * 6); B.sword.scale.setScalar(max(0.02, smoothstep(0, 1, S0.sw)));
      object.updateMatrixWorld(true); for (const c of cols) { a1.copy(c.l).applyMatrix4(c.b.matrixWorld); c.x = a1.x; c.y = a1.y; c.z = a1.z; } if (cape.mesh.visible) cape.update(dt, object, B.chest, cols); regalia.update(dt, { air: S0.air, speed: S0.speed, shown: U.uDissolve.value < 0.3 });
    },
    dispose() { regalia.dispose(); mat.dispose(); wmat.dispose(); aura.material.dispose(); iceMat.dispose(); cmat.dispose(); cape.geo.dispose(); skel.dispose(); object.removeFromParent(); },
    stats() { return { tris: (mBody.geometry.index.count + mSword.geometry.index.count + cape.geo.index.count) / 3, draws: 3 }; }, state: S0,
  };
  api.setSkin('aurora'); api.setArmorTier(0); api.setWeaponTier(0); api.update(0); return api;
}
