// All game audio, synthesised: one-shot samples are rendered in plain JS (cached), music and ambience run on WebAudio.
import * as THREE from 'three';
import { bossSamples, renderBossSample, renderBossTheme } from './bossmusic.js';
import { rng, clamp, lerp } from './util.js';

const SR = 44100, TAU = Math.PI * 2;
const mk = (d) => new Float32Array(Math.ceil(d * SR));
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
let R = rng(1); // reseeded per rendered sound: deterministic variants
const rr = (a, b) => a + (b - a) * R();
const sweep = (a, b, u, c = 1) => a * Math.pow(b / a, Math.pow(u, c));

// ---------------------------------------------------------------- DSP layers (each adds into a buffer)
function env(i, n, a, shape) { // i samples in, n total, a attack samples
  if (shape === 'bell') { const u = i / n; return Math.pow(Math.sin(Math.PI * Math.pow(u, 0.7)), 2); }
  if (shape === 'hold') return Math.min(1, i / a) * Math.min(1, ((n - i) / n) * 4);
  return i < a ? i / a : Math.exp((-6.2 * (i - a)) / (n - a)) * Math.min(1, (n - i) / 200);
}
function nz(b, o) { // filtered noise
  const { t = 0, d = 0.2, a = 0.001, amp = 1, f0 = 1000, f1 = f0, q = 1, type = 'bp', shape, c = 1, am = 0, amf = 20 } = o;
  const s = (t * SR) | 0, n = Math.min((d * SR) | 0, b.length - s), A = Math.max(1, a * SR), k = 1 / q; let i1 = 0, i2 = 0, g = 0, a1 = 0, a2 = 0, a3 = 0, sl = 0, ph = R() * 6;
  for (let i = 0; i < n; i++) {
    if (!(i & 31)) { const f = clamp(sweep(f0, f1, i / n, c), 15, 17000); g = Math.tan((Math.PI * f) / SR); a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2; if (am) sl = lerp(sl, 1 - am * R(), 0.25 + amf / 200); else sl = 1; }
    const x = R() * 2 - 1, v3 = x - i2, v1 = a1 * i1 + a2 * v3, v2 = i2 + a2 * i1 + a3 * v3; i1 = 2 * v1 - i1; i2 = 2 * v2 - i2;
    b[s + i] += (type === 'bp' ? v1 * k : type === 'lp' ? v2 : x - k * v1 - v2) * env(i, n, A, shape) * amp * sl;
  }
  return b;
}
function tone(b, o) { // sine / tri / saw with pitch sweep, optional FM and vibrato
  const { t = 0, d = 0.3, a = 0.002, amp = 1, f0 = 200, f1 = f0, c = 0.5, w = 'sin', shape, fm = 0, fr = 2, vib = 0, vf = 5.5 } = o;
  const s = (t * SR) | 0, n = Math.min((d * SR) | 0, b.length - s), A = Math.max(1, a * SR); let p = 0, m = 0;
  for (let i = 0; i < n; i++) { const u = i / n, f = sweep(f0, f1, u, c) * (1 + vib * Math.sin((TAU * vf * i) / SR)); m += (f * fr) / SR; p += f / SR; const x = p + (fm ? (fm * (1 - u) * Math.sin(TAU * m)) / TAU : 0), q = x - Math.floor(x); const y = w === 'sin' ? Math.sin(TAU * q) : w === 'tri' ? 4 * Math.abs(q - 0.5) - 1 : 1 - 2 * q; b[s + i] += y * env(i, n, A, shape) * amp; }
  return b;
}
function modal(b, o) { // struck resonant body: sum of decaying partials
  const { t = 0, amp = 1, f = 400, r = [1, 2.76, 5.4, 8.93], d = 0.6, tilt = 0.6, damp = 0.5, a = 0.0006, det = 0.004 } = o, s = (t * SR) | 0;
  r.forEach((k, j) => { for (const e of det ? [-1, 1] : [0]) { const fr = f * k * (1 + e * det * R()); if (fr > 15000) continue; const dd = d / Math.pow(k, damp), n = Math.min((dd * SR) | 0, b.length - s), w = (TAU * fr) / SR, ph = R() * TAU, g = (amp * Math.pow(k, -tilt)) / (det ? 2 : 1), A = a * SR, q = Math.exp(-6.2 / n), c1 = 2 * q * Math.cos(w), c2 = q * q; let y1 = (Math.sin(ph - w) * g) / q, y2 = (Math.sin(ph - 2 * w) * g) / (q * q); for (let i = 0; i < n; i++) { const y = c1 * y1 - c2 * y2; y2 = y1; y1 = y; b[s + i] += i < A ? (y * i) / A : y; } } });
  return b;
}
function crackle(b, o) { const { t = 0, d = 0.5, n = 20, amp = 0.5, lo = 900, hi = 4000, dd = 0.012, c = 1.6 } = o; for (let i = 0; i < n; i++) nz(b, { t: t + d * Math.pow(R(), c), d: dd * rr(0.5, 2), amp: amp * rr(0.2, 1), f0: rr(lo, hi), q: rr(1, 4) }); return b; }
const VOW = { ah: [[730, 1], [1090, 0.6], [2440, 0.25]], oh: [[450, 1], [800, 0.5], [2600, 0.12]], ee: [[300, 1], [2200, 0.45], [3000, 0.25]], uh: [[520, 1], [1190, 0.45], [2390, 0.16]], er: [[490, 1], [1350, 0.6], [1690, 0.45]] };
function voice(b, o) { // creature / human throat: rough glottal source into moving formants
  const { t = 0, d = 0.6, a = 0.04, amp = 1, f0 = 100, f1 = f0 * 0.8, c = 1, from = 'ah', to = from, size = 1, rough = 0.4, breath = 0.25, arc = 0, shape, jit = 0.03, trem = 0, tf = 25, q = 7 } = o;
  const s = (t * SR) | 0, n = Math.min((d * SR) | 0, b.length - s), A = a * SR, F = VOW[from], T = VOW[to], st = F.map(() => [0, 0, 0, 0, 0]); let p = 0, j = 0, lp = 0, cyc = 1;
  for (let i = 0; i < n; i++) {
    const u = i / n; if (!(i & 31)) { j = lerp(j, R() * 2 - 1, 0.12); for (let k = 0; k < 3; k++) { const f = lerp(F[k][0], T[k][0], u) / size, g = Math.tan((Math.PI * Math.min(f, 12000)) / SR), z = 1 / (q + k * 2), S = st[k]; S[2] = 1 / (1 + g * (g + z)); S[3] = g * S[2]; S[4] = g * S[3]; } }
    p += (sweep(f0, f1, u, c) * (1 + arc * Math.sin(Math.PI * u)) * (1 + jit * j * 3)) / SR; if (p >= 1) { p -= 1; cyc = 1 - rough * R(); }
    let x = (Math.pow(1 - p, 3) * 2 - 0.5) * cyc; x += (R() * 2 - 1) * breath * (0.4 + 0.6 * (1 - p)); lp += (x - lp) * 0.55; x = lp; let y = x * 0.12;
    for (let k = 0; k < 3; k++) { const S = st[k], v3 = x - S[1], v1 = S[2] * S[0] + S[3] * v3, v2 = S[1] + S[3] * S[0] + S[4] * v3; S[0] = 2 * v1 - S[0]; S[1] = 2 * v2 - S[1]; y += v1 * lerp(F[k][1], T[k][1], u) * 0.32; }
    if (trem) y *= 1 - trem * (0.5 + 0.5 * Math.sin((TAU * tf * i) / SR + j)); b[s + i] += y * amp * (shape ? env(i, n, A, shape) : Math.min(1, i / A) * Math.pow(1 - u, 0.8));
  }
  return b;
}
function pluck(b, o) { // Karplus-Strong string with soft pick
  const { t = 0, f = 220, d = 2, amp = 1, bright = 0.5 } = o, s = (t * SR) | 0, P = SR / f - 0.5, N = Math.floor(P), fr = P - N, L = new Float32Array(N + 1); let l1 = 0, l2 = 0, mean = 0; for (let i = 0; i < N; i++) { l1 += (R() * 2 - 1 - l1) * (0.15 + bright * 0.6); l2 += (l1 - l2) * (0.25 + bright * 0.6); L[i] = l2 * Math.sin((Math.PI * i) / N) ** 0.3; mean += L[i]; } for (let i = 0; i < N; i++) L[i] -= mean / N;
  let i0 = 0, prev = 0, ap = 0, apx = 0, m = 0; for (const v of L) m = Math.max(m, Math.abs(v)); const g = Math.pow(0.001, 1 / (f * d)), cf = (1 - fr) / (1 + fr), n = Math.min(b.length - s, (d * SR) | 0);
  for (let i = 0; i < n; i++) { const x = L[i0], y = (x + prev) * 0.5 * g; prev = x; const z = cf * y + apx - cf * ap; apx = y; ap = z; L[i0] = z; i0 = (i0 + 1) % N; b[s + i] += (x / (m || 1)) * amp * Math.min(1, (n - i) / 800) * Math.min(1, i / 20); }
  return b;
}
function lpf(b, f) { const k = 1 - Math.exp((-TAU * f) / SR); let y = 0; for (let i = 0; i < b.length; i++) b[i] = y += (b[i] - y) * k; return b; }
function drive(b, k) { for (let i = 0; i < b.length; i++) b[i] = Math.tanh(b[i] * k); return b; }
function finish(b, peak) { // DC block, normalise, de-click
  let x1 = 0, y = 0, m = 0; for (let i = 0; i < b.length; i++) { const x = b[i] === b[i] ? b[i] : 0; y = x - x1 + 0.9985 * y; x1 = x; b[i] = y; m = Math.max(m, Math.abs(y)); }
  const g = m > 1e-6 ? peak / m : 0, n = b.length, f = Math.min(400, n >> 2); for (let i = 0; i < n; i++) b[i] *= g * Math.min(1, i / 24) * Math.min(1, (n - i) / f); return b;
}

// ---------------------------------------------------------------- sound recipes: name -> [variants, peak, fn(), {opts}]
const METAL = [1, 1.51, 2.27, 2.76, 3.73, 5.4, 6.8, 8.9], ICEM = [1, 1.63, 2.41, 3.9, 5.2, 7.1];
const step = (fn, ex) => [4, 0.5, fn, { rev: 0.04, gap: 0.09, max: 3, ex }]; // ex: which approved example this is, part of the random seed
// ---- shared layers of the recipes below
const mix = (b, s, t, g = 1) => { const o = (t * SR) | 0; for (let i = 0; i < s.length && o + i < b.length; i++) b[o + i] += s[i] * g; return b; };
const air = (b, t, d, f0, f1, q, amp = 1) => nz(b, { t, d, shape: 'bell', f0, f1, q, c: 0.9, amp });
// one contact with a material: (buffer, time, loudness, brightness, length)
const MAT = {
  stone(b, t, a, k, l) { nz(b, { t, d: 0.03 * l, f0: 1700 * k, f1: 700 * k, q: 1, amp: a }); modal(b, { t, f: 620 * k, r: [1, 1.83, 2.9], d: 0.05 * l, amp: a * 0.35 }); tone(b, { t, d: 0.07 * l, f0: 150 * k, f1: 65, amp: a * 0.8 }); crackle(b, { t: t + 0.008, d: 0.07 * l, n: 9, amp: a * 0.35, lo: 1800 * k, hi: 5200 * k, dd: 0.004 }); },
  grass(b, t, a, k, l) { crackle(b, { t, d: 0.17 * l, n: 60, amp: a * 0.55, lo: 2000 * k, hi: 6000 * k, dd: 0.008, c: 1.2 }); nz(b, { t, d: 0.15 * l, a: 0.02, f0: 1500 * k, f1: 900 * k, q: 0.6, amp: a * 0.35, am: 0.8, amf: 40 }); nz(b, { t, d: 0.07 * l, type: 'lp', f0: 380, f1: 130, amp: a * 1.1 }); },
  dirt(b, t, a, k, l) { nz(b, { t, d: 0.08 * l, type: 'lp', f0: 850 * k, f1: 220, amp: a * 1.1 }); tone(b, { t, d: 0.08 * l, f0: 105 * k, f1: 48, amp: a * 0.8 }); crackle(b, { t: t + 0.01, d: 0.1 * l, n: 20, amp: a * 0.4, lo: 600 * k, hi: 2400 * k, dd: 0.007 }); },
  snow(b, t, a, k, l) { crackle(b, { t, d: 0.18 * l, n: 90, amp: a * 0.6, lo: 900 * k, hi: 3400 * k, dd: 0.009, c: 1 }); nz(b, { t, d: 0.17 * l, a: 0.04, f0: 1300 * k, f1: 2100 * k, q: 1.2, am: 0.9, amf: 60, amp: a * 0.4 }); nz(b, { t, d: 0.1 * l, type: 'lp', f0: 240, amp: a }); },
  wood(b, t, a, k, l) { modal(b, { t, f: 175 * k, r: [1, 2.3, 3.9, 5.7], d: 0.15 * l, amp: a, tilt: 0.7 }); nz(b, { t, d: 0.02, f0: 1400 * k, q: 0.8, amp: a * 0.7 }); tone(b, { t, d: 0.08 * l, f0: 95, f1: 60, amp: a * 0.5 }); },
  metal(b, t, a, k, l) { modal(b, { t, f: 430 * k, r: METAL, d: 0.32 * l, amp: a * 0.4, tilt: 0.7, damp: 0.8 }); nz(b, { t, d: 0.025, f0: 2800 * k, q: 0.8, amp: a * 0.8 }); tone(b, { t, d: 0.06 * l, f0: 140, f1: 70, amp: a * 0.6 }); },
  climb(b, t, a, k, l) { nz(b, { t, d: 0.14 * l, a: 0.03, f0: 1000 * k, f1: 600 * k, q: 1, am: 0.85, amf: 40, amp: a * 0.7 }); crackle(b, { t, d: 0.16 * l, n: 26, amp: a * 0.45, lo: 900 * k, hi: 3600 * k, dd: 0.008, c: 1 }); tone(b, { t: t + 0.04, d: 0.08 * l, f0: 130, f1: 70, amp: a * 0.6 }); },
  flesh(b, t, a, k, l) { nz(b, { t, d: 0.09 * l, type: 'lp', f0: 1500 * k, f1: 220, amp: a * 1.2 }); tone(b, { t, d: 0.15 * l, f0: 165 * k, f1: 46, c: 0.4, amp: a }); crackle(b, { t: t + 0.006, d: 0.09 * l, n: 14, amp: a * 0.6, lo: 500 * k, hi: 1900 * k, dd: 0.016 }); },
  ice(b, t, a, k, l) { nz(b, { t, d: 0.045 * l, f0: 3200 * k, f1: 1300 * k, q: 0.7, amp: a * 0.9 }); for (let i = 0; i < 12; i++) modal(b, { t: t + 0.22 * l * R() ** 2, f: rr(1500, 5000) * k, r: [1, 1.63], d: rr(0.05, 0.2) * l, amp: a * rr(0.08, 0.26) }); tone(b, { t, d: 0.1 * l, f0: 210, f1: 80, amp: a * 0.6 }); },
  spirit(b, t, a, k, l) { nz(b, { t, d: 0.4 * l, a: 0.008, f0: 1700 * k, f1: 420 * k, q: 6, amp: a }); tone(b, { t, d: 0.45 * l, a: 0.008, f0: 560 * k, f1: 180 * k, fm: 3, fr: 1.41, amp: a * 0.4 }); tone(b, { t, d: 0.1 * l, f0: 150, f1: 60, amp: a * 0.6 }); },
};
const softStep = (mat) => step(() => { const b = mk(0.5), k = rr(0.88, 1.14); MAT[mat](b, 0, 0.7, k * 0.7, 1); return lpf(b, 1900); }, 1);
const heavyStep = (mat) => step(() => { const b = mk(0.5), k = rr(0.88, 1.14); tone(b, { d: 0.2, f0: 88 * k, f1: 34, c: 0.5, amp: 1.5 }); MAT[mat](b, 0, 0.9, k * 0.78, 1.5); MAT[mat](b, 0.11, 0.35, k * 0.9, 1.2); return b; }, 3);
const lightStep = () => { const b = mk(0.5), k = rr(0.88, 1.14); MAT.dirt(b, 0, 1, k * 1.45, 0.6); return b; };
const whoosh = (len, f) => () => { const b = mk(len + 0.6), k = rr(0.9, 1.12) * f; air(b, 0, len, 500 * k, 1700 * k, 1.1); air(b, len * 0.2, len * 0.6, 1700 * k, 3600 * k, 1.4, 0.35); return b; };
const dryHit = (mat) => () => { const b = mk(0.9), k = rr(0.9, 1.12); MAT[mat](b, 0, 1, k * 1.15, 0.65); return b; };
// throats: how = 0 natural, 1 deeper and bigger, 3 rattling snarl, 4 layered monster
const beast = (how, o) => () => {
  const v = rr(0.9, 1.1), f0 = o.f0 * v, f1 = (o.f1 ?? o.f0 * 0.75) * v, b = mk(o.d * 1.35 + 0.1), lp = o.lp ?? 4200, size = o.size ?? 1;
  if (how === 0) { voice(b, { ...o, f0, f1 }); return lpf(drive(b, 1.6), lp); }
  if (how === 1) { voice(b, { ...o, d: o.d * 1.25, f0: f0 * 0.66, f1: f1 * 0.62, size: size * 1.3 }); voice(b, { ...o, d: o.d * 1.25, f0: f0 * 0.33, f1: f1 * 0.31, size: size * 1.3, amp: 0.5, breath: 0.1 }); return lpf(drive(b, 2), lp * 0.7); }
  if (how === 3) { voice(b, { ...o, f0: f0 * 0.9, f1, rough: 0.9, trem: 0.85, tf: (o.tf ?? 28) * 1.1, arc: 0.2 }); return lpf(drive(b, 3.2), lp); }
  voice(b, { ...o, f0, f1, rough: 0.6 }); voice(b, { ...o, t: 0.02, f0: f0 * 0.51, f1: f1 * 0.49, size: size * 1.45, amp: 0.8, trem: 0.4, tf: 19 }); voice(b, { ...o, t: 0.01, f0: f0 * 1.52, f1: f1 * 1.4, size: size * 0.85, amp: 0.3, breath: 0.8 }); tone(b, { d: o.d, a: 0.05, f0: 62, f1: 34, amp: 0.3 }); return lpf(drive(b, 2.4), lp);
};
const helmet = (d, f0, f1, from) => { const b = mk(d * 1.4 + 0.1), k = rr(0.94, 1.07); voice(b, { d, a: 0.015, f0: f0 * 0.8 * k, f1: f1 * 0.8 * k, from, to: 'oh', rough: 0.3, breath: 0.5 }); modal(b, { f: 430, r: METAL, d: 0.25, amp: 0.1 }); lpf(b, 1300); return lpf(drive(b, 1.5), 5200); };
const rumble = (d) => () => { const b = mk(d * 1.5 + 0.2), k = rr(0.93, 1.08); tone(b, { d: d * 1.4, f0: 80 * k, f1: 24, c: 0.5, amp: 1.1 }); nz(b, { d: d * 1.45, a: 0.02, type: 'lp', f0: 800, f1: 70, am: 0.55, amf: 14, amp: 1.4 }); crackle(b, { t: 0.1, d: d * 1.2, n: 40, amp: 0.35, lo: 250, hi: 1400, dd: 0.03 }); return b; };
const glass = (d) => () => { const b = mk(d * 1.3 + 0.2); rr(0, 1); nz(b, { d: 0.09, type: 'hp', f0: 2600, amp: 0.9 }); for (let j = 0; j < 40; j++) modal(b, { t: d * 0.9 * R() ** 2.4, f: rr(2200, 7500), r: [1, 1.63, 2.4], d: rr(0.04, 0.16), amp: rr(0.05, 0.2) }); return b; };
const shimmer = (d, chord) => { const b = mk(d * 1.4 + 0.2), k = rr(0.98, 1.03); chord.forEach((m, j) => modal(b, { t: j * 0.035, f: mtof(m + 12) * k, r: [1, 2.01, 3.4], d: d * 1.1, amp: 0.4, tilt: 1.1 })); for (let j = 0; j < 14; j++) modal(b, { t: rr(0, d * 0.7), f: rr(2500, 6000), r: [1], d: 0.2, amp: 0.06 }); return b; };
// one note on an instrument, and a short tune: [time stretch, note length]
const NOTE = {
  harp: [1, 1, (b, t, m, d, a) => { const f = mtof(m); pluck(b, { t, f, d, bright: 0.45, amp: a * 0.8 }); modal(b, { t, f, r: [1, 2], d: d * 0.5, amp: a * 0.2, det: 0 }); }],
  bells: [1, 1.1, (b, t, m, d, a) => modal(b, { t, f: mtof(m), r: [1, 2, 2.99, 4.2, 5.4], d, tilt: 1.3, damp: 0.8, amp: a * 0.8, a: 0.002, det: 0.0014 })],
  brass: [1.35, 0.75, (b, t, m, d, a) => { const f = mtof(m); for (const e of [0.997, 1.003]) tone(b, { t, d, a: 0.035, f0: f * e, w: 'saw', vib: 0.003, amp: a * 0.26 }); tone(b, { t, d, a: 0.03, f0: f / 2, w: 'tri', amp: a * 0.35 }); }],
  box: [0.9, 0.9, (b, t, m, d, a) => { modal(b, { t, f: mtof(m) * 2, r: [1, 3.01, 6.2], d: d * 0.6, tilt: 1.1, amp: a * 0.6, det: 0.0005 }); tone(b, { t, d: 0.02, f0: 2600, f1: 1400, amp: a * 0.12 }); }],
};
const tune = (inst, notes, dt, d, chord = [], sub = 0) => () => { const [ts, ds, play] = NOTE[inst], gap = dt * ts, b = mk(gap * notes.length + d * 1.3 + 0.1), end = gap * (notes.length - 1); notes.forEach((m, j) => play(b, j * gap, m, d * ds, 0.6 + (0.4 * j) / notes.length)); chord.forEach((m) => play(b, end, m, d * 1.2, 0.4)); if (sub) tone(b, { t: end, d: 0.8, f0: 98, f1: 41, amp: sub }); return inst === 'brass' ? lpf(b, 2600) : b; };
const RECIPES = {
  // --- melee
  swing: [4, 0.5, whoosh(0.26, 1), { rev: 0.06, max: 4 }],
  swing_heavy: [3, 0.62, whoosh(0.44, 0.62), { rev: 0.1 }],
  hit_flesh: [4, 0.72, dryHit('flesh'), { rev: 0.08, max: 5, ex: 3 }],
  hit_metal: [4, 0.6, () => { const b = mk(1.3), k = rr(0.9, 1.12); tone(b, { d: 0.95, f0: 120 * k, f1: 26, c: 0.35, amp: 1.2 }); MAT.metal(b, 0, 1, k, 1.8); nz(b, { d: 0.8, type: 'lp', f0: 1500, f1: 90, amp: 0.6 }); return drive(b, 1.5); }, { rev: 0.16, max: 5, ex: 4 }],
  hit_stone: [4, 0.72, () => { const b = mk(0.9), k = rr(0.9, 1.12); nz(b, { d: 0.09, a: 0.004, f0: 6500 * k, f1: 2400, q: 1.4, amp: 1.1 }); modal(b, { f: 2100 * k, r: [1, 1.51, 2.27], d: 0.3, amp: 0.16 }); MAT.stone(b, 0.022, 0.8, k * 1.25, 1); return b; }, { rev: 0.12, max: 5, ex: 1 }],
  hit_ice: [4, 0.6, dryHit('ice'), { rev: 0.18, max: 5, ex: 3 }],
  hit_spirit: [3, 0.55, dryHit('spirit'), { rev: 0.4, ex: 3 }],
  crit: [3, 0.72, () => { const b = mk(1.5), k = rr(0.95, 1.06); tone(b, { d: 0.35, f0: 170 * k, f1: 32, c: 0.4, amp: 1.4 }); MAT.flesh(b, 0, 1, 0.9, 1.6); crackle(b, { t: 0.015, d: 0.1, n: 16, amp: 0.9, lo: 900, hi: 2600, dd: 0.008 }); return drive(b, 2); }, { rev: 0.2, max: 3 }],
  parry: [3, 0.72, () => { const b = mk(2); rr(0, 1); MAT.metal(b, 0, 0.8, 2.4, 0.9); nz(b, { t: 0.01, d: 0.32, a: 0.01, f0: 4200, f1: 6500, q: 3, am: 0.6, amf: 50, amp: 0.9 }); return crackle(b, { t: 0.05, d: 0.5, n: 24, amp: 0.4, lo: 3500, hi: 8000, dd: 0.004 }); }, { rev: 0.35, ex: 3 }],
  block: [3, 0.62, () => { const b = mk(0.9), k = rr(0.92, 1.08); tone(b, { d: 0.26, f0: 110 * k, f1: 36, amp: 1.4 }); return nz(b, { d: 0.1, type: 'lp', f0: 700, f1: 160, amp: 1.1 }); }, { rev: 0.14, ex: 2 }],
  shield_break: [1, 0.65, () => { const b = mk(1.5); for (let j = 0; j < 14; j++) MAT.wood(b, 0.35 * R() ** 2, rr(0.25, 0.9), rr(1.2, 3.4), 0.6); return crackle(b, { d: 0.5, n: 40, amp: 0.7, lo: 900, hi: 3600, dd: 0.006 }); }, { rev: 0.35 }],
  // --- movement
  dodge: [3, 0.42, () => { const b = mk(0.8), k = rr(0.93, 1.08); air(b, 0, 0.2, 400, 1000, 1, 0.6); MAT.dirt(b, 0.14, 0.9, k, 1.4); MAT.dirt(b, 0.27, 0.6, k * 1.1, 1.2); return nz(b, { t: 0.12, d: 0.3, a: 0.04, f0: 700, f1: 400, q: 0.7, am: 0.7, amf: 40, amp: 0.5 }); }, { rev: 0.05, ex: 2 }],
  jump: [3, 0.36, () => { const b = mk(0.55), k = rr(0.94, 1.08); MAT.dirt(b, 0, 1, k * 1.1, 1); return air(b, 0.03, 0.22, 350, 1100, 0.9, 0.6); }, { rev: 0.04, ex: 1 }],
  land: [3, 0.5, () => { const b = lightStep(); tone(b, { d: 0.18, f0: 140, f1: 40, amp: 0.4 }); return mix(b, lightStep(), 0.035, 0.7); }, { rev: 0.06, ex: 4 }],
  step_stone: softStep('stone'),
  step_grass: heavyStep('grass'),
  step_dirt: softStep('dirt'),
  step_snow: heavyStep('snow'),
  step_wood: heavyStep('wood'),
  step_metal: heavyStep('metal'),
  climb: [4, 0.36, heavyStep('climb')[2], { rev: 0.06, ex: 3 }],
  // --- player body
  hurt: [3, 0.62, () => helmet(0.3, 205, 120, 'ah'), { rev: 0.08, gap: 0.18, max: 2, ex: 4 }],
  player_death: [1, 0.68, () => { const s = helmet(1.1, 185, 72, 'ah'), b = mk(2.6); mix(b, s, 0); MAT.metal(b, 1.0, 0.5, 0.6, 1); MAT.dirt(b, 1.02, 1.2, 0.7, 2); tone(b, { t: 1.02, d: 0.4, f0: 85, f1: 34, amp: 0.9 }); for (const m of [50, 53, 57]) tone(b, { t: 0.4, d: 2, a: 0.5, f0: mtof(m), w: 'tri', amp: 0.08 }); return b; }, { rev: 0.5, ex: 4 }],
  heartbeat: [1, 0.5, () => { const b = mk(0.75); for (const [t, a] of [[0, 1], [0.21, 0.75]]) { tone(b, { t, d: 0.15, f0: 78, f1: 42, amp: a }); nz(b, { t, d: 0.05, type: 'lp', f0: 240, amp: a * 0.5 }); } return b; }, { rev: 0 }],
  // --- creatures
  growl_goblin: [3, 0.6, beast(4, { d: 0.45, f0: 210, f1: 150, from: 'er', to: 'ah', size: 0.85, rough: 0.6, trem: 0.4, tf: 31 }), { rev: 0.18, max: 3, ex: 4 }],
  growl_brute: [3, 0.6, beast(4, { d: 0.9, f0: 78, f1: 55, from: 'oh', to: 'ah', size: 1.35, rough: 0.6, trem: 0.4, tf: 24, lp: 3000 }), { rev: 0.18, max: 3, ex: 4 }],
  growl_wolf: [3, 0.6, beast(3, { d: 0.85, f0: 105, f1: 88, from: 'er', to: 'uh', size: 1.05, rough: 0.8, breath: 0.55, trem: 0.65, tf: 33 }), { rev: 0.18, max: 3, ex: 3 }],
  growl_wraith: [3, 0.5, () => { const d = 1.4, b = mk(d + 0.1), k = rr(0.92, 1.1); voice(b, { d, a: d * 0.25, f0: 330 * k, f1: 240 * k, arc: 0.2, from: 'oh', to: 'uh', breath: 0.7, rough: 0.05, q: 10, shape: 'bell' }); return air(b, 0, d, 700, 1100, 6, 0.4); }, { rev: 0.55, max: 2 }],
  growl_imp: [3, 0.6, beast(4, { d: 0.38, f0: 420, f1: 300, arc: 0.25, from: 'ee', to: 'ah', size: 0.75, rough: 0.5, trem: 0.45, tf: 38, lp: 4800 }), { rev: 0.18, max: 3, ex: 4 }],
  growl_hound: [3, 0.6, beast(4, { d: 0.95, f0: 84, f1: 66, from: 'er', to: 'oh', size: 1.2, rough: 0.9, breath: 0.6, trem: 0.7, tf: 27 }), { rev: 0.18, max: 3, ex: 4 }],
  growl_knight: [3, 0.6, beast(0, { d: 0.6, f0: 105, f1: 82, from: 'uh', to: 'oh', size: 1.1, rough: 0.35, breath: 0.7, lp: 2400 }), { rev: 0.3, max: 3 }],
  enemy_attack: [3, 0.6, beast(4, { d: 0.36, f0: 170, f1: 125, a: 0.02, from: 'uh', to: 'ah', rough: 0.55, breath: 0.4 }), { rev: 0.18, max: 3, ex: 4 }],
  enemy_hurt: [3, 0.6, beast(4, { d: 0.24, f0: 200, f1: 135, a: 0.01, from: 'ah', to: 'uh', size: 0.95, rough: 0.55, breath: 0.4 }), { rev: 0.18, max: 3, ex: 4 }],
  enemy_death: [3, 0.6, beast(1, { d: 0.95, f0: 195, f1: 62, a: 0.02, from: 'ah', to: 'oh', rough: 0.6, breath: 0.5, trem: 0.3 }), { rev: 0.18, max: 3, ex: 1 }],
  enemy_death_big: [3, 0.6, beast(4, { d: 1.5, f0: 110, f1: 36, a: 0.03, from: 'ah', to: 'oh', size: 1.4, rough: 0.7, breath: 0.5, trem: 0.4, tf: 19, lp: 3000 }), { rev: 0.3, max: 3, ex: 4 }],
  enemy_death_small: [3, 0.6, beast(4, { d: 0.5, f0: 430, f1: 160, a: 0.01, from: 'ee', to: 'uh', size: 0.75, rough: 0.5, trem: 0.4, lp: 4800 }), { rev: 0.18, max: 3, ex: 4 }],
  wraith_death: [2, 0.55, () => { const d = 1.8, b = mk(d + 0.1), k = rr(0.92, 1.1); air(b, 0, d, 2600 * k, 4300 * k, 5); air(b, d * 0.1, d * 0.8, 1500 * k, 2300 * k, 8, 0.8); for (let j = 0; j < 5; j++) air(b, rr(0, d * 0.7), 0.16, rr(3000, 5500), rr(3000, 5500), 3, 0.6); return b; }, { rev: 0.6, ex: 1 }],
  enemy_spawn: [2, 0.5, () => { const d = 0.9, b = mk(d * 1.4 + 0.2), k = rr(0.98, 1.03); [45, 52, 57, 60].forEach((m, j) => voice(b, { t: j * 0.015, d: d * 1.2, a: 0.06, f0: mtof(m) * k, f1: mtof(m) * k, from: 'oh', to: 'ah', rough: 0.02, breath: 0.2, jit: 0.005, q: 5, shape: 'hold', amp: 0.6 })); return air(b, 0, d, 900, 3400, 1.5, 0.35); }, { rev: 0.35, ex: 1 }],
  howl: [2, 0.55, () => { const b = mk(3), k = rr(0.95, 1.05); voice(b, { d: 0.95, a: 0.25, f0: 344 * k, f1: 430 * k, c: 0.4, arc: 0.3, from: 'uh', to: 'oh', rough: 0.05, breath: 0.2, jit: 0.007, q: 6, shape: 'hold' }); return lpf(b, 2800); }, { rev: 0.65, ex: 4 }],
  horror_call: [2, 0.95, () => { const d = 7.2, b = mk(d + 0.3), k = rr(0.94, 1.06), top = mk(d + 0.3); // something the size of a world opens its mouth
    voice(b, { d, a: 1.5, f0: 50 * k, f1: 27 * k, arc: 0.5, from: 'oh', to: 'ah', size: 2.7, rough: 0.95, breath: 0.6, trem: 0.6, tf: 7, shape: 'bell' }); voice(b, { t: 0.5, d: d - 0.6, a: 1.2, f0: 76 * k, f1: 38 * k, arc: 0.7, from: 'uh', to: 'oh', size: 2.1, rough: 0.9, breath: 0.9, trem: 0.4, tf: 13, shape: 'bell', amp: 0.7 }); drive(b, 2.2);
    voice(top, { t: 1.1, d: d - 2.2, a: 1.4, f0: 310 * k, f1: 148 * k, arc: -0.35, from: 'ee', to: 'oh', size: 1.9, rough: 0.35, breath: 0.5, jit: 0.05, trem: 0.7, tf: 5, shape: 'bell', amp: 0.35 }); tone(top, { t: 0.4, d: d - 0.8, a: 1.6, f0: 34, f1: 21, shape: 'bell', amp: 0.8 }); nz(top, { d, shape: 'bell', type: 'lp', f0: 90, f1: 240, am: 0.6, amf: 16, amp: 1.4 }); return lpf(mix(b, top, 0), 2300); }, { rev: 0.95, amb: 1, prio: 2, ref: 34, gap: 6, max: 1 }],
  worm_call: [2, 0.6, () => { const b = mk(2.8), k = rr(0.85, 1.15); voice(b, { d: 2.5, a: 0.5, f0: 64 * k, f1: 40 * k, arc: 0.8, from: 'er', to: 'uh', size: 2, rough: 1, breath: 1, trem: 0.8, tf: 26, shape: 'bell' }); crackle(b, { t: 0.3, d: 1.9, n: 40, amp: 0.25, lo: 300, hi: 1400, dd: 0.02 }); return lpf(b, 1900); }, { rev: 0.7, amb: 1, ref: 16, max: 2 }],
  worm_hole: [1, 0.5, () => { const b = mk(1.9); tone(b, { d: 1.7, a: 0.7, f0: 48, f1: 170, fm: 5, fr: 1.41, shape: 'bell', amp: 0.7 }); return nz(b, { d: 1.8, a: 0.9, shape: 'bell', f0: 260, f1: 1500, q: 3, amp: 0.7 }); }, { rev: 0.7, amb: 1, ref: 14, max: 2 }],
  amb_whisper: [4, 0.3, () => { const b = mk(3.2); for (let i = 0; i < 7; i++) voice(b, { t: 0.1 + i * rr(0.26, 0.4), d: rr(0.18, 0.5), a: 0.06, f0: rr(70, 95), from: ['er', 'ee', 'uh', 'ah', 'oh'][(R() * 5) | 0], to: ['uh', 'ee', 'oh'][(R() * 3) | 0], rough: 0.1, breath: 3.5, size: rr(0.95, 1.3), q: 9, shape: 'bell', amp: rr(0.4, 1) }); return b; }, { rev: 0.85, amb: 1, ref: 9, max: 2 }],
  amb_groan: [3, 0.5, () => { const b = mk(5.2), f = rr(58, 92); for (const [r, a] of [[1, 1], [1.06, 0.8], [2.41, 0.3], [3.33, 0.14]]) tone(b, { d: 5, a: 1.6, f0: f * r, f1: f * r * rr(0.66, 0.84), fm: 1.2, fr: 0.51, vib: 0.02, vf: 0.7, w: 'tri', shape: 'bell', amp: a }); nz(b, { d: 5, shape: 'bell', f0: 420, f1: 180, q: 14, am: 0.7, amf: 9, amp: 0.8 }); return drive(b, 1.6); }, { rev: 0.9, amb: 1, ref: 14, max: 2 }],
  boss_roar: [2, 0.85, beast(4, { d: 2.3, f0: 76, f1: 45, a: 0.16, arc: 0.5, from: 'oh', to: 'ah', size: 1.5, rough: 0.8, breath: 0.8, trem: 0.45, tf: 21, lp: 3200 }), { rev: 0.45, prio: 2, ref: 16, gap: 0.6, max: 2, ex: 4 }],
  boss_death: [1, 0.85, () => { const s = beast(4, { d: 2.3, f0: 112, f1: 30, a: 0.05, from: 'ah', to: 'oh', size: 1.55, rough: 0.8, breath: 0.8, trem: 0.5, tf: 17, lp: 3200 })(), b = mk(4.4); let m = 0; for (const v of s) m = Math.max(m, Math.abs(v)); mix(b, s, 0, 1 / m); tone(b, { t: 1.9, d: 1.6, f0: 84, f1: 24, c: 0.4, amp: 1 }); nz(b, { t: 1.9, d: 1.8, type: 'lp', f0: 1100, f1: 80, amp: 1 }); return crackle(b, { t: 1.95, d: 2, n: 50, amp: 0.6, lo: 300, hi: 1900, dd: 0.03 }); }, { rev: 0.5, prio: 2, ref: 16, ex: 4 }],
  slam: [3, 0.88, rumble(0.9), { rev: 0.32, prio: 1, ref: 10, ex: 2 }],
  stone_crumble: [2, 0.6, () => { const b = mk(1.9); crackle(b, { d: 1.6, n: 170, amp: 0.8, lo: 1200, hi: 5000, dd: 0.007, c: 1.1 }); return nz(b, { d: 1.6, a: 0.1, f0: 900, f1: 500, q: 0.5, am: 0.6, amp: 0.3 }); }, { rev: 0.25, ex: 2 }],
  // --- ranged and magic
  arrow_shoot: [3, 0.5, () => { const b = mk(0.75), k = rr(0.95, 1.06); pluck(b, { f: 140 * k, d: 0.16, amp: 0.5, bright: 0.2 }); air(b, 0.02, 0.26, 1700, 900, 1, 0.5); return lpf(b, 2400); }, { rev: 0.1, ex: 4 }],
  arrow_hit: [3, 0.55, () => { const b = mk(0.7), k = rr(0.92, 1.1); MAT.wood(b, 0, 1, 3 * k, 0.4); return crackle(b, { d: 0.12, n: 14, amp: 0.8, lo: 1500, hi: 4500, dd: 0.005 }); }, { rev: 0.1, ex: 3 }],
  fire_cast: [3, 0.6, () => { const d = 0.85, b = mk(d * 1.3 + 0.1), k = rr(0.93, 1.08); nz(b, { d: d * 1.25, a: 0.05, type: 'lp', f0: 1900 * k, f1: 500, am: 0.7, amf: 30, amp: 1.3 }); return nz(b, { d, a: 0.04, f0: 700, f1: 350, q: 0.8, am: 0.6, amp: 0.6 }); }, { rev: 0.18, ex: 1 }],
  explosion: [3, 0.86, rumble(1.2), { rev: 0.35, prio: 1, ref: 9, ex: 2 }],
  ice_cast: [3, 0.5, glass(0.85), { rev: 0.4, ex: 3 }],
  ice_hit: [3, 0.6, glass(0.7), { rev: 0.3, ex: 3 }],
  wave: [2, 0.62, () => { const d = 0.75, b = mk(d * 1.4 + 0.2); rr(0, 1); crackle(b, { d: d * 0.9, n: 60, amp: 0.8, lo: 1800, hi: 6500, dd: 0.007 }); [57, 64].forEach((m) => tone(b, { d, a: 0.005, f0: mtof(m - 12) * 0.94, f1: mtof(m - 12) * 1.02, fm: 5, fr: 1.5, w: 'saw', amp: 0.3 })); tone(b, { d: 0.25, f0: 200, f1: 50, amp: 0.7 }); return lpf(b, 7000); }, { rev: 0.35, ex: 4 }],
  nova: [2, 0.85, () => { const b = shimmer(1.4, [45, 57, 64, 69]); tone(b, { d: 1, f0: 140, f1: 28, c: 0.35, amp: 1.5 }); return nz(b, { d: 0.8, type: 'lp', f0: 3000, f1: 140, c: 0.45, amp: 0.8 }); }, { rev: 0.45, prio: 1 }],
  aegis: [1, 0.62, () => shimmer(1.5, [57, 61, 64, 69]), { rev: 0.45 }],
  heal: [1, 0.5, tune('box', [64, 68, 71, 76, 80], 0.08, 1.3), { rev: 0.45, gap: 0.4, ex: 4 }],
  potion: [1, 0.5, () => { const b = mk(1.6); tone(b, { d: 0.05, f0: 380, f1: 900, amp: 0.8 }); nz(b, { d: 0.02, f0: 1600, q: 1, amp: 0.6 }); nz(b, { t: 0.08, d: 0.9, a: 0.05, type: 'hp', f0: 4500, am: 0.8, amf: 60, amp: 0.5 }); [76, 80, 83].forEach((m, j) => NOTE.bells[2](b, 0.25 + j * 0.1, m, 0.7, 0.5)); return b; }, { rev: 0.2, ex: 3 }],
  lava_burn: [2, 0.5, () => { const d = 0.75, b = mk(d * 1.3 + 0.1), k = rr(0.93, 1.08); nz(b, { d, a: 0.01, f0: 5200 * k, f1: 2400, q: 0.7, am: 0.5, amf: 50 }); return nz(b, { d: d * 0.5, type: 'lp', f0: 600, f1: 160, amp: 0.6 }); }, { rev: 0.1, gap: 0.3, ex: 3 }],
  splash: [2, 0.5, () => { const b = mk(1.1); nz(b, { d: 0.7, a: 0.01, type: 'lp', f0: 1500, f1: 200, am: 0.4, amp: 1.2 }); tone(b, { d: 0.3, f0: 120, f1: 45, amp: 0.9 }); for (let j = 0; j < 12; j++) { const f = rr(200, 600); tone(b, { t: rr(0.02, 0.9), d: rr(0.03, 0.08), f0: f, f1: f * 1.7, shape: 'bell', amp: 0.5 * rr(0.4, 1) }); } return b; }, { rev: 0.15, ex: 1 }],
  // --- rewards
  levelup: [1, 0.68, tune('box', [62, 66, 69, 74, 78, 81], 0.1, 1.9, [62, 66, 69, 74], 0.7), { rev: 0.45, prio: 2, ex: 4 }],
  gold: [4, 0.4, () => { const b = mk(0.9), k = rr(0.95, 1.07); for (const [t, f, amp, d] of [[0, 2700, 1, 0.55], [0.07, 3600, 0.6, 0.6]]) { modal(b, { t, f: f * k, r: [1, 1.47, 2.09, 2.56], d, amp, tilt: 0.7 }); nz(b, { t, d: 0.005, type: 'hp', f0: 4000, amp: amp * 0.4 }); } return b; }, { rev: 0.12, gap: 0.05, ex: 1 }],
  pickup: [2, 0.42, tune('box', [76, 83], 0.07, 0.5), { rev: 0.2, ex: 4 }],
  loot_common: [1, 0.4, tune('bells', [69, 74], 0.08, 0.5), { rev: 0.2, ex: 1 }],
  loot_uncommon: [1, 0.45, tune('bells', [69, 74, 78], 0.08, 0.75), { rev: 0.25, ex: 1 }],
  loot_rare: [1, 0.5, tune('bells', [69, 74, 78, 81], 0.085, 1.1), { rev: 0.35, prio: 1, ex: 1 }],
  loot_epic: [1, 0.55, tune('bells', [62, 69, 74, 78, 81, 86], 0.085, 1.5, [62, 69]), { rev: 0.45, prio: 1, ex: 1 }],
  loot_legendary: [1, 0.68, tune('bells', [57, 62, 66, 69, 74, 78, 81, 86], 0.095, 2.3, [50, 62, 66, 69], 0.9), { rev: 0.5, prio: 2, ex: 1 }],
  equip: [2, 0.5, () => { const b = mk(0.95), k = rr(0.95, 1.06); nz(b, { d: 0.26, a: 0.05, f0: 650 * k, f1: 1100, q: 2.2, am: 0.9, amf: 50 }); MAT.flesh(b, 0.24, 0.5, 1.3, 0.5); return b; }, { rev: 0.12 }],
  chest: [1, 0.62, () => { const b = mk(2.8); MAT.wood(b, 0, 0.8, 1.2, 1); [62, 66, 69, 74, 78, 81].forEach((m, j) => NOTE.harp[2](b, 0.1 + j * 0.07, m, 1.6, 0.6)); [74, 78, 81].forEach((m) => NOTE.bells[2](b, 0.55, m, 1.5, 0.35)); return b; }, { rev: 0.35, prio: 1, ex: 3 }],
  checkpoint: [1, 0.6, tune('brass', [57, 64, 69, 73, 76], 0.13, 2.4, [57, 64, 69]), { rev: 0.55, prio: 1, ex: 3 }],
  // --- interface
  ui_click: [1, 0.32, () => { const b = mk(0.12); modal(b, { f: 620, r: [1, 2.4], d: 0.07, amp: 0.7 }); nz(b, { d: 0.012, f0: 2200, q: 1, amp: 0.4 }); return b; }, { rev: 0.05, gap: 0.06 }],
  ui_hover: [1, 0.14, () => modal(mk(0.08), { f: 980, r: [1, 2], d: 0.05 }), { rev: 0.03, gap: 0.05, max: 2 }],
  ui_open: [1, 0.32, () => { const b = mk(0.35); nz(b, { d: 0.25, shape: 'bell', f0: 500, f1: 1600, q: 1, am: 0.4 }); modal(b, { t: 0.05, f: 520, r: [1, 2, 3], d: 0.25, amp: 0.4 }); return b; }, { rev: 0.1 }],
  ui_close: [1, 0.3, () => { const b = mk(0.3); nz(b, { d: 0.2, shape: 'bell', f0: 1400, f1: 450, q: 1, am: 0.4 }); modal(b, { t: 0.05, f: 390, r: [1, 2], d: 0.2, amp: 0.4 }); return b; }, { rev: 0.1 }],
  ui_error: [1, 0.32, () => { const b = mk(0.35); tone(b, { d: 0.13, f0: 196, f1: 185, w: 'tri', amp: 0.8 }); tone(b, { t: 0.12, d: 0.2, f0: 155, f1: 147, w: 'tri', amp: 0.8 }); return b; }, { rev: 0.05, gap: 0.2 }],
  skill_learn: [1, 0.5, tune('harp', [66, 73, 78, 85], 0.075, 1.2, [66, 73]), { rev: 0.4 }],
  // --- ambience one-shots
  amb_bird: [7, 0.3, () => { const b = mk(1.9); rr(0, 1); let t = 0; while (t < 1.3) { const d = rr(0.05, 0.16), g = rr(2100, 4300); tone(b, { t, d, f0: g, f1: g * rr(0.75, 1.3), shape: 'bell', amp: rr(0.5, 1), vib: 0.03, vf: 30 }); t += d + rr(0.01, 0.06); } return b; }, { rev: 0.5, amb: true, ex: 3 }],
  amb_ice: [4, 0.25, () => { const b = mk(1.6); modal(b, { f: rr(240, 520), r: ICEM, d: 1.2, amp: 0.4, tilt: 1 }); tone(b, { d: 1, a: 0.01, f0: rr(300, 500), f1: 120, c: 0.3, amp: 0.4 }); return lpf(b, 3500); }, { rev: 0.8, amb: true }],
  amb_lava: [5, 0.4, () => { const b = mk(1.6); nz(b, { d: 1.1, a: 0.1, f0: 4200, f1: 2600, q: 0.7, am: 0.6, amp: 0.4 }); for (const [t, f, d, a] of [[0.3, 110, 0.14, 1], [0.7, 90, 0.18, 0.8]]) { tone(b, { t, d, f0: f, f1: f * 2.4, shape: 'bell', amp: a }); nz(b, { t: t + d * 0.8, d: 0.03, type: 'lp', f0: 900, amp: a * 0.4 }); } return b; }, { rev: 0.25, amb: true, ex: 2 }],
  amb_leaves: [3, 0.25, () => nz(mk(2.6), { d: 2.5, shape: 'bell', f0: 2200, f1: 3400, q: 0.6, am: 0.7, amf: 20 }), { rev: 0.15, amb: true }],
};
// ---- instrument samples for the music engine: name -> [base midi list, fn(midi)]
const spread = (f, n, c) => Array.from({ length: n }, (_, i) => f * Math.pow(2, ((n > 1 ? (i / (n - 1)) * 2 - 1 : 0) * c + rr(-2, 2)) / 1200));
function ensemble(b, f, n, cents, { d, a, rel = 0.3, w, vib = 0.003, amp = 1, t = 0 }) { const N = Math.min(b.length, (d * SR) | 0), s = (t * SR) | 0; for (const q of spread(f, n, cents)) { let p = R(); const vf = rr(4.6, 6), vp = R() * TAU; for (let i = 0; i < N && s + i < b.length; i++) { p += (q * (1 + vib * Math.min(1, i / SR) * Math.sin((TAU * vf * i) / SR + vp))) / SR; p -= Math.floor(p); b[s + i] += (w ? w(p) : 1 - 2 * p) * (amp / n) * Math.min(1, i / (a * SR)) * Math.min(1, (N - i) / (rel * SR)); } } return b; }
const INST = {
  harp: [[41, 49, 57, 65, 73, 81], (m) => { const f = mtof(m), b = mk(2.6); pluck(b, { f, d: clamp(3.4 - (m - 40) * 0.035, 1.2, 2.6), bright: 0.42 }); modal(b, { f, r: [1, 2], d: 1.2, amp: 0.25, tilt: 1.2, det: 0 }); return finish(lpf(b, 5200), 0.7); }],
  bell: [[67, 76, 85], (m) => finish(modal(mk(2.6), { f: mtof(m), r: [1, 2.0, 2.99, 5.4], d: 2.4, tilt: 1.9, damp: 0.9, a: 0.002, det: 0.0012 }), 0.6)],
  spic: [[36, 43, 50, 57, 64, 71], (m) => { const f = mtof(m), b = mk(0.42); ensemble(b, f, 5, 12, { d: 0.4, a: 0.012, rel: 0.12, vib: 0 }); for (let i = 0; i < b.length; i++) b[i] *= Math.exp((-7 * i) / b.length); nz(b, { d: 0.03, f0: 2500, q: 1, amp: 0.06 }); return finish(lpf(lpf(b, clamp(f * 14, 1800, 5600)), 6500), 0.65); }],
  brass: [[38, 45, 52, 59, 66], (m) => { const f = mtof(m), b = mk(1.5); ensemble(b, f, 4, 9, { d: 1.45, a: 0.05, rel: 0.7 }); let y = 0, z = 0; for (let i = 0; i < b.length; i++) { const u = i / SR, fc = f * (1.4 + 6 * Math.min(1, u / 0.08) * Math.exp(-u * 2.2)), k = 1 - Math.exp((-TAU * fc) / SR); y += (b[i] - y) * k; z += (y - z) * k; b[i] = z * Math.exp(-u * 1.1); } return finish(b, 0.65); }],
  choir: [[53, 60, 67, 74], (m) => { const b = mk(4.6); for (let k = 0; k < 3; k++) voice(b, { t: k * 0.02, d: 4.4, f0: mtof(m) * (1 + rr(-0.005, 0.005)), f1: mtof(m) * (1 + rr(-0.005, 0.005)), from: 'ah', to: 'oh', size: rr(0.92, 1.08), rough: 0.02, breath: 0.12, jit: 0.004, q: 5, shape: 'hold', a: 0.6, amp: 0.3 }); return finish(lpf(b, 3200), 0.6); }],
  flute: [[62, 70, 78], (m) => { const f = mtof(m), b = mk(2.6), N = b.length; let p = 0; for (let i = 0; i < N; i++) { const t = i / SR, v = 1 + 0.0055 * clamp((t - 0.25) * 3) * Math.sin(TAU * 5.1 * t); p += (f * v) / SR; const e = Math.min(1, t / 0.07) * Math.min(1, (N - i) / (0.4 * SR)); b[i] = e * (Math.sin(TAU * p) + 0.28 * Math.sin(2 * TAU * p) + 0.1 * Math.sin(3 * TAU * p)); } nz(b, { d: 2.5, a: 0.04, f0: f * 2, q: 1.5, amp: 0.09, shape: 'hold' }); return finish(b, 0.6); }],
  taiko: [[0], () => { const b = mk(1.1); tone(b, { d: 1, f0: 98, f1: 46, c: 0.3, amp: 1.2 }); tone(b, { d: 0.5, f0: 170, f1: 96, c: 0.3, amp: 0.4 }); nz(b, { d: 0.09, type: 'lp', f0: 1500, f1: 300, amp: 0.8 }); return finish(drive(b, 1.5), 0.9); }],
  tom: [[0], () => { const b = mk(0.6); tone(b, { d: 0.5, f0: 190, f1: 112, c: 0.3 }); nz(b, { d: 0.06, f0: 1200, q: 0.7, amp: 0.6 }); return finish(b, 0.8); }],
  frame: [[0], () => { const b = mk(0.6); tone(b, { d: 0.45, f0: 130, f1: 82, c: 0.3 }); nz(b, { d: 0.12, f0: 700, f1: 350, q: 0.9, amp: 0.5 }); return finish(lpf(b, 2600), 0.7); }],
  rim: [[0], () => { const b = mk(0.12); modal(b, { f: 780, r: [1, 1.8, 2.9], d: 0.07 }); nz(b, { d: 0.02, f0: 2400, q: 1, amp: 0.4 }); return finish(b, 0.5); }],
  shaker: [[0], () => finish(nz(mk(0.13), { d: 0.12, a: 0.03, f0: 5600, q: 1.1 }), 0.35)],
  snare: [[0], () => { const b = mk(0.32); nz(b, { d: 0.26, f0: 2400, f1: 1500, q: 0.6, amp: 0.8 }); tone(b, { d: 0.13, f0: 210, f1: 150, amp: 0.7 }); return finish(lpf(b, 6500), 0.6); }],
  cymbal: [[0], () => { const b = mk(3); nz(b, { d: 2.9, a: 1.9, type: 'hp', f0: 3200, amp: 0.7 }); modal(b, { t: 1.5, f: 410, r: METAL, d: 1.3, amp: 0.03, a: 0.3 }); return finish(lpf(b, 9000), 0.4); }],
};
function wind(b, lo, hi, q, a, rate) { const n = b.length; const ks = 1 - Math.exp((-6.283 * lo) / SR); let soft = 0, i1 = 0, i2 = 0, g = 0, a1 = 0, gust = 0; const p1 = rr(0, 6), p2 = rr(0, 6), k = 1 / q; for (let i = 0; i < n; i++) { if (!(i & 31)) { const t = i / SR; gust = 0.5 + 0.3 * Math.sin(t * rate + p1) + 0.2 * Math.sin(t * rate * 2.3 + p2); g = Math.tan((Math.PI * lo * Math.pow(hi / lo, gust)) / SR); a1 = 1 / (1 + g * (g + k)); } soft += (R() * 2 - 1 - soft) * ks; const v3 = soft * 3 - i2, v1 = a1 * (i1 + g * v3), v2 = i2 + g * v1; i1 = 2 * v1 - i1; i2 = 2 * v2 - i2; b[i] += v1 * k * a * (0.25 + 0.75 * gust); } return b; }
const LOOPS = { bed_abyss: [0, (b) => { // three drones that never agree, a slow breath, and something knocking far below
    for (const [f, a, v] of [[36.7, 0.5, 0.11], [38.6, 0.42, 0.17], [52.1, 0.26, 0.07], [77.6, 0.1, 0.23]]) tone(b, { d: 9.7, shape: 'hold', a: 1, f0: f, vib: 0.012, vf: v, w: 'tri', amp: a }); wind(b, 90, 420, 3, 0.9, 0.45); wind(b, 1500, 2600, 26, 0.16, 0.9); for (const t of [1.3, 1.72, 5.9, 6.3]) tone(b, { t, d: 0.7, a: 0.03, f0: 44, f1: 27, amp: 0.85 }); lpf(b, 2600); }],
 // seamless ambience beds: name -> [approved example, fn(buffer)]
  bed_forest: [0, (b) => wind(b, 300, 900, 0.6, 1, 0.7)],
  bed_frost: [2, (b) => { wind(b, 700, 1300, 16, 1, 0.8); wind(b, 1000, 1700, 20, 0.6, 1.1); wind(b, 300, 800, 0.6, 0.5, 0.7); }],
  bed_ember: [0, (b) => { nz(b, { d: 9.7, shape: 'hold', a: 0.5, type: 'lp', f0: 90, am: 0.4, amf: 12, amp: 4 }); tone(b, { d: 9.7, shape: 'hold', a: 1, f0: 41, vib: 0.02, vf: 0.3, amp: 0.3 }); }],
};
function seamless(b, x = 0.8) { const X = (x * SR) | 0, n = b.length - X, o = b.slice(0, n); for (let i = 0; i < X; i++) { const u = i / X; o[i] = b[i] * Math.sqrt(u) + b[n + i] * Math.sqrt(1 - u); } let m = 0; for (const v of o) m = Math.max(m, Math.abs(v)); for (let i = 0; i < n; i++) o[i] *= 0.7 / (m || 1); return o; }

const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
export const SOUND_NAMES = Object.keys(RECIPES);
/** Pure sample render (also used by tests): Float32Array at 44.1 kHz. */
export function renderSound(name, variant = 0) { const r = RECIPES[name]; R = rng(hash(name) + (r[3].ex ?? 0) * 104729 + variant * 7919); return finish(r[2](), r[1]); }
export const INSTRUMENTS = INST;
export const renderInst = (name, m) => { R = rng(hash(name) + m); return INST[name][1](m); };
export const renderLoop = (name) => { const [ex, fn] = LOOPS[name], b = mk(9.8); R = rng(hash(name) + ex * 104729); fn(b); return seamless(b); };

const ALIAS = { alert: 'enemy_attack', blink: 'enemy_spawn', teleport: 'enemy_spawn', shieldbreak: 'shield_break', summon: 'enemy_spawn', click: 'ui_click', hover: 'ui_hover', ui: 'ui_click', ui_select: 'ui_click', ui_back: 'ui_close', ui_confirm: 'ui_click', open: 'ui_open', close: 'ui_close', error: 'ui_error', deny: 'ui_error', whoosh: 'swing', sword: 'swing', attack: 'swing', heavy: 'swing_heavy', hit: 'hit_flesh', impact: 'hit_flesh', flesh: 'hit_flesh', metal: 'hit_metal', stone: 'hit_stone', clang: 'parry', step: 'step_stone', footstep: 'step_stone', arrow: 'arrow_shoot', bow: 'arrow_shoot', shoot: 'arrow_shoot', fire: 'fire_cast', fireball: 'fire_cast', fire_hit: 'explosion', ice: 'ice_cast', iceshard: 'ice_cast', frost: 'ice_cast', ice_break: 'ice_hit', cast: 'wave', magic: 'wave', lumenwave: 'wave', shield: 'aegis', drink: 'potion', loot: 'loot_common', coin: 'gold', coins: 'gold', roar: 'boss_roar', growl: 'growl_goblin', enemy_growl: 'growl_goblin', death: 'enemy_death', die: 'enemy_death', enemy_die: 'enemy_death', spawn: 'enemy_spawn', quake: 'slam', stomp: 'slam', ground_slam: 'slam', rock: 'stone_crumble', rock_hit: 'hit_stone', crumble: 'stone_crumble', level_up: 'levelup', victory: 'levelup', beacon: 'checkpoint', chest_open: 'chest', skill: 'skill_learn', learn: 'skill_learn', burn: 'lava_burn', lava: 'lava_burn', water: 'splash', attack_enemy: 'enemy_attack', wraith: 'growl_wraith', wolf: 'growl_wolf', hound: 'growl_hound', charge: 'enemy_attack', player_hurt: 'hurt', roll: 'dodge', dash: 'dodge', mantle: 'climb', explode: 'explosion', shockwave: 'nova' };
const TYPES = { fox: ['flesh', 'growl_wolf', 'enemy_death'], twintail: ['flesh', 'growl_hound', 'enemy_death_big'], foxwisp: ['spirit', 'growl_wraith', 'wraith_death'], foxblade: ['metal', 'growl_wolf', 'enemy_death_big'], viper: ['flesh', 'enemy_attack', 'enemy_death_small'], gorgon: ['flesh', 'growl_wraith', 'enemy_death'], sentinel: ['stone', 'growl_knight', 'enemy_death_big'], apprentice: ['flesh', 'growl_wraith', 'enemy_death'], tome: ['flesh', 'growl_imp', 'enemy_death_small'], golem: ['stone', 'growl_brute', 'enemy_death_big'], kitsune: ['flesh', 'growl_wolf', 'boss_death'], medusa: ['flesh', 'growl_wraith', 'boss_death'], archmage: ['flesh', 'growl_wraith', 'boss_death'], dragon: ['stone', 'growl_brute', 'boss_death'], hydra: ['stone', 'growl_brute', 'boss_death'], unbound: ['stone', 'growl_brute', 'boss_death'], alphahound: ['flesh', 'growl_hound', 'enemy_death_big'], spiderling: ['flesh', 'enemy_attack', 'enemy_death_small'], hornet: ['flesh', 'growl_imp', 'enemy_death_small'], mantis: ['metal', 'growl_wraith', 'enemy_death'], mimic: ['stone', 'growl_brute', 'enemy_death_big'], broodmother: ['stone', 'growl_wraith', 'boss_death'], goblin: ['flesh', 'growl_goblin', 'enemy_death'], archer: ['flesh', 'growl_goblin', 'enemy_death'], brute: ['flesh', 'growl_brute', 'enemy_death_big'], mossking: ['stone', 'growl_brute', 'boss_death'], wolf: ['flesh', 'growl_wolf', 'enemy_death'], wraith: ['spirit', 'growl_wraith', 'wraith_death'], frostguard: ['ice', 'growl_knight', 'enemy_death_big'], jotunn: ['ice', 'growl_brute', 'boss_death'], imp: ['flesh', 'growl_imp', 'enemy_death_small'], emberknight: ['metal', 'growl_knight', 'enemy_death_big'], hellhound: ['flesh', 'growl_hound', 'enemy_death_big'], warlord: ['metal', 'growl_brute', 'boss_death'], scarab: ['stone', 'growl_imp', 'enemy_death_small'], acolyte: ['flesh', 'growl_wraith', 'enemy_death'], jackal: ['metal', 'growl_wolf', 'enemy_death_big'], scorpion: ['stone', 'growl_hound', 'boss_death'], voidling: ['spirit', 'growl_wraith', 'wraith_death'], stalker: ['ice', 'growl_hound', 'enemy_death_big'], riftknight: ['metal', 'growl_knight', 'enemy_death_big'], nyxar: ['spirit', 'growl_wraith', 'boss_death'] };

// ---------------------------------------------------------------- music themes
// chords: midi pitch lists (low -> high); sections of 4 bars played in `form` order
const TH = {
  menu: { bpm: 66, scale: [2, 4, 5, 7, 9, 10, 0], form: 'AABA', A: [[38, 50, 57, 62, 65, 69], [34, 46, 58, 62, 65, 69], [41, 53, 60, 65, 69, 72], [36, 48, 60, 64, 67, 74]], B: [[43, 55, 58, 62, 67, 70], [34, 46, 58, 62, 65, 70], [45, 52, 57, 62, 64, 69], [45, 52, 57, 61, 64, 69]], arp: 'harp', arpG: 0.42, lead: 'flute', leadG: 0.3, padG: 0.34, padF: 900, choir: 0.16, perc: null, base: 0.35 },
  forest: { bpm: 84, scale: [9, 11, 0, 2, 4, 6, 7], form: 'AABAC', A: [[45, 52, 57, 60, 64, 69], [41, 53, 57, 60, 65, 69], [36, 48, 55, 60, 64, 67], [43, 50, 55, 59, 62, 67]], B: [[45, 52, 57, 60, 64, 72], [40, 52, 55, 59, 64, 71], [41, 53, 57, 60, 65, 72], [43, 50, 55, 59, 62, 74]], C: [[38, 50, 57, 60, 65, 69], [45, 52, 57, 60, 64, 69], [41, 53, 57, 60, 65, 69], [40, 52, 56, 59, 64, 68]], arp: 'harp', arpG: 0.46, lead: 'flute', leadG: 0.34, padG: 0.27, padF: 1100, perc: 'light', base: 0.25 },
  frost: { bpm: 70, scale: [4, 6, 7, 9, 11, 0, 2], form: 'AABA', A: [[40, 52, 59, 64, 66, 71], [36, 48, 60, 64, 67, 71], [43, 50, 59, 62, 67, 71], [42, 50, 57, 62, 66, 69]], B: [[40, 52, 59, 64, 67, 71], [47, 54, 59, 62, 66, 71], [36, 48, 59, 64, 67, 71], [45, 52, 57, 60, 64, 66]], arp: 'bell', arpG: 0.24, lead: 'flute', leadG: 0.22, padG: 0.36, padF: 800, choir: 0.2, perc: 'light', base: 0.2 },
  ember: { bpm: 92, scale: [0, 1, 3, 5, 7, 8, 10], form: 'AABA', A: [[36, 48, 55, 60, 63, 67], [37, 49, 56, 61, 65, 68], [36, 48, 55, 60, 63, 67], [34, 46, 53, 58, 61, 65]], B: [[44, 51, 56, 60, 63, 68], [41, 48, 56, 60, 65, 68], [37, 49, 56, 61, 65, 68], [43, 50, 55, 59, 62, 67]], arp: 'harp', arpG: 0.2, ost: 0.42, lead: 'brass', leadG: 0.2, padG: 0.28, padF: 700, choir: 0.16, perc: 'war', base: 0.45 },
  desert: { bpm: 88, scale: [2, 3, 6, 7, 9, 10, 0], form: 'AABA', A: [[38, 50, 57, 62, 66, 69], [39, 51, 58, 63, 67, 70], [38, 50, 57, 62, 66, 69], [36, 48, 55, 60, 63, 67]], B: [[43, 50, 55, 58, 62, 67], [39, 51, 58, 63, 67, 70], [36, 48, 55, 60, 63, 67], [38, 50, 57, 62, 66, 72]], arp: 'harp', arpG: 0.38, ost: 0.18, lead: 'flute', leadG: 0.32, padG: 0.26, padF: 850, perc: 'war', base: 0.3 },
  abyss: { bpm: 44, scale: [1, 2, 4, 7, 8, 10], form: 'AABA', A: [[37, 44, 50, 55, 61, 67], [38, 44, 51, 56, 62, 65], [37, 43, 50, 56, 61, 64], [36, 42, 49, 54, 61, 66]], B: [[34, 41, 47, 52, 59, 64], [35, 41, 48, 53, 59, 65], [37, 43, 50, 55, 62, 68], [36, 42, 48, 55, 61, 66]], arp: 'bell', arpG: 0.1, lead: null, padG: 0.44, padF: 430, choir: 0.42, perc: 'light', base: 0.06 },
  astral: { bpm: 62, scale: [1, 3, 4, 6, 8, 9, 11], form: 'AABA', A: [[37, 49, 56, 61, 64, 71], [45, 52, 57, 61, 64, 68], [40, 52, 59, 64, 68, 71], [42, 49, 57, 61, 66, 68]], B: [[45, 52, 59, 61, 64, 71], [47, 54, 59, 63, 66, 73], [37, 49, 56, 61, 64, 68], [44, 51, 56, 59, 63, 66]], arp: 'bell', arpG: 0.27, lead: 'flute', leadG: 0.2, padG: 0.38, padF: 950, choir: 0.3, perc: 'light', base: 0.2 },
  silk: { bpm: 72, scale: [0, 1, 3, 5, 6, 8, 10], form: 'AABA', A: [[36, 48, 54, 60, 63, 66], [37, 49, 56, 60, 65, 68], [36, 48, 55, 60, 63, 67], [35, 47, 54, 59, 62, 65]], B: [[41, 48, 56, 60, 63, 68], [37, 49, 56, 61, 65, 68], [42, 49, 54, 60, 63, 66], [35, 47, 53, 59, 62, 68]], arp: 'harp', arpG: 0.3, ost: 0.2, lead: 'flute', leadG: 0.2, padG: 0.36, padF: 720, choir: 0.24, perc: 'light', base: 0.25 },
  victory: { bpm: 88, scale: [2, 4, 6, 7, 9, 11, 1], form: 'AB', A: [[38, 50, 57, 62, 66, 69], [45, 52, 57, 61, 64, 69], [47, 54, 59, 62, 66, 71], [43, 50, 59, 62, 67, 71]], B: [[38, 50, 57, 62, 66, 74], [43, 55, 59, 62, 67, 71], [45, 52, 57, 61, 64, 73], [38, 50, 57, 62, 66, 74]], arp: 'harp', arpG: 0.46, lead: 'brass', leadG: 0.22, padG: 0.34, padF: 1300, choir: 0.22, perc: 'march', base: 0.6 },
};
const RHY = [[[0, 6], [6, 2], [8, 8]], [[0, 4], [4, 4], [8, 6], [14, 2]], [[0, 12], [12, 4]], [[2, 2], [4, 4], [8, 4], [12, 4]], [[0, 3], [3, 3], [6, 2], [8, 8]]];
const ARP = [[0, 1, 2, 3, 4, 3, 2, 1], [0, 2, 1, 3, 2, 4, 3, 2], [0, 1, 3, 2, 4, 2, 3, 1]];

const BOSS_GAIN = 1.4; // as loud in a fight as the level themes at their peak

// ---------------------------------------------------------------- engine
export const renderSample = (kind, name, i) => (kind === 's' ? renderSound(name, i) : kind === 'i' ? renderInst(name, i) : kind === 'b' ? renderBossSample(name, i) : renderLoop(name));
export function createAudio(G, opts = {}) {
  const AC = opts.context ? null : typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
  const vol = { master: 0.8, music: 0.6, sfx: 0.9 }; let ctx = null, bus = null, want = null, wantAmb = null, track = null, amb = null, dead = !opts.context && !AC;
  const raw = new Map(), bufs = new Map(), voices = [], last = {}, turn = {}; let intensity = 0, bossHeat = 0;
  const set = (p, v, t = 0.05) => { try { p.setTargetAtTime(v, ctx.currentTime, t); } catch { p.value = v; } };
  const curve = (v) => Math.pow(clamp(v ?? 0), 1.6);

  function rawOf(kind, name, i) { const k = kind + name + i; let b = raw.get(k); if (!b) raw.set(k, (b = renderSample(kind, name, i))); return b; }
  function bufOf(kind, name, i) { const k = kind + name + i; let a = bufs.get(k); if (!a) { const d = rawOf(kind, name, i); a = ctx.createBuffer(1, d.length, SR); a.copyToChannel(d, 0); bufs.set(k, a); raw.delete(k); } return a; }

  function boot(c) {
    ctx = c; const g = (v = 1, to) => { const n = ctx.createGain(); n.gain.value = v; if (to) n.connect(to); return n; };
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.knee.value = 14; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.22;
    const lim = ctx.createWaveShaper(), cv = new Float32Array(2049); for (let i = 0; i < 2049; i++) { const x = (i / 1024 - 1) * 1.6, a = Math.abs(x); cv[i] = Math.sign(x) * (a < 0.6 ? a : 0.6 + 0.36 * Math.tanh((a - 0.6) / 0.36)); } lim.curve = cv; // transparent below 0.6, never above 0.96
    const pre = g(1 / 1.6, lim); comp.connect(pre); lim.connect(ctx.destination);
    const master = g(curve(vol.master), comp), sfx = g(curve(vol.sfx), master), music = g(curve(vol.music) * 0.8, master), ambb = g(curve(vol.sfx) * 0.75, master);
    // generated hall impulse: early taps + decaying, progressively darker decorrelated noise; a convolver only accepts buffers at the context's own rate
    const sr = ctx.sampleRate, L = (2.6 * sr) | 0, ir = ctx.createBuffer(2, L, sr), r = rng(99); for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let y = 0, e = 0; for (let i = 0; i < L; i++) { const t = i / sr, k = 0.5 * Math.exp(-t * 1.6) + 0.06; y += (r() * 2 - 1 - y) * k; d[i] = y * Math.exp(-t * 2.5) * Math.min(1, t / 0.012); } for (let j = 0; j < 9; j++) d[((0.009 + 0.075 * r()) * sr) | 0] += (r() < 0.5 ? -1 : 1) * 0.5 * (1 - j / 12); for (let i = 0; i < L; i++) e += d[i] * d[i]; e = 1 / Math.sqrt(e); for (let i = 0; i < L; i++) d[i] *= e; }
    const conv = ctx.createConvolver(); conv.normalize = false; conv.buffer = ir; const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 160; const rs = g(1, hp), rm = g(1, hp); hp.connect(conv); conv.connect(g(0.85, master));
    // reverb sends follow their bus volume
    bus = { master, sfx, music, amb: ambb, revS: rs, revM: rm, g }; rs.gain.value = curve(vol.sfx); rm.gain.value = curve(vol.music) * 0.8;
    if (want) startMusic(want); if (wantAmb) startAmb(wantAmb);
  }

  // ---- one-shots
  const _p = new THREE.Vector3(), _f = new THREE.Vector3(), _u = new THREE.Vector3();
  function play(name, o = {}) {
    if (dead || !name) return null; let r = RECIPES[name]; if (!r) { name = ALIAS[name] || ALIAS[String(name).toLowerCase()] || (RECIPES['ui_' + name] ? 'ui_' + name : null); r = name && RECIPES[name]; if (!r) return null; }
    if (!ctx || (ctx.state !== 'running' && !opts.context)) return null; const c = r[3] || {}, now = ctx.currentTime; if (now - (last[name] ?? -9) < (c.gap ?? 0.035)) return null;
    try {
      const vis = !!o.pos; let near = 1; if (vis && G.camera) { const d = G.camera.getWorldPosition(_p).distanceTo(o.pos), ref = c.ref ?? 7; if (!(d < 60 + ref * 3)) return null; near = ref / (ref + Math.max(0, d - ref)); }
      const prio = (c.prio ?? 0) + near; for (let i = voices.length - 1; i >= 0; i--) if (voices[i].end < now) voices.splice(i, 1);
      const same = voices.filter((v) => v.name === name); if (same.length >= (c.max ?? 4)) kill(same[0]); if (voices.length >= 28) { let w = voices[0]; for (const v of voices) if (v.prio < w.prio) w = v; if (w.prio > prio) return null; kill(w); }
      last[name] = now; const i = r[0] > 1 ? (turn[name] = ((turn[name] ?? 0) + 1 + ((Math.random() * (r[0] - 1)) | 0)) % r[0]) : 0;
      const s = ctx.createBufferSource(); s.buffer = bufOf('s', name, i); const rate = (o.rate ?? 1) * (c.prio === 2 || /^(ui|loot|level|heal|check)/.test(name) ? 1 : 0.95 + Math.random() * 0.1); s.playbackRate.value = clamp(rate, 0.25, 4);
      const g = ctx.createGain(); g.gain.value = clamp(o.volume ?? 1, 0, 2); s.connect(g); let out = g, pan = null;
      if (vis) { pan = ctx.createPanner(); pan.panningModel = 'equalpower'; pan.distanceModel = 'inverse'; pan.refDistance = c.ref ?? 7; pan.rolloffFactor = 1.15; pan.maxDistance = 90; if (pan.positionX) { pan.positionX.value = o.pos.x; pan.positionY.value = o.pos.y; pan.positionZ.value = o.pos.z; } else pan.setPosition(o.pos.x, o.pos.y, o.pos.z); g.connect(pan); out = pan; }
      out.connect(o.bus || (c.amb ? bus.amb : bus.sfx)); let send = null; if (c.rev) { send = ctx.createGain(); send.gain.value = c.rev; out.connect(send); send.connect(bus.revS); }
      s.start(now); const v = { name, prio, s, g, end: now + s.buffer.duration / rate }; voices.push(v); s.onended = () => { s.disconnect(); g.disconnect(); pan?.disconnect(); send?.disconnect(); }; return v;
    } catch (e) { return null; }
  }
  function kill(v) { const i = voices.indexOf(v); if (i >= 0) voices.splice(i, 1); try { v.g.gain.setTargetAtTime(0, ctx.currentTime, 0.015); v.s.stop(ctx.currentTime + 0.09); } catch { /* already stopped */ } }

  // ---- music
  function note(tr, inst, m, t, g, layer, dur = 0, pan = 0) {
    const bases = INST[inst][0]; let b = bases[0]; for (const x of bases) if (Math.abs(x - m) < Math.abs(b - m)) b = x;
    const s = ctx.createBufferSource(); s.buffer = bufOf('i', inst, b); if (b) s.playbackRate.value = Math.pow(2, (m - b) / 12); else if (m) s.playbackRate.value = m; const a = ctx.createGain(); a.gain.setValueAtTime(g, t); let out = a; s.connect(a);
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; a.connect(p); out = p; } out.connect(tr.L[layer]); s.start(t); if (dur) { a.gain.setValueAtTime(g, t + dur); a.gain.setTargetAtTime(0, t + dur, 0.12); s.stop(t + dur + 0.8); } s.onended = () => { s.disconnect(); a.disconnect(); if (out !== a) out.disconnect(); };
  }
  function pad(tr, m, t, d, g) { // detuned saw pair per note, slow swell
    [-1, 1].forEach((k) => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = k * (5 + (m % 3)); const a = ctx.createGain(); a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(g, t + Math.min(1.1, d * 0.4)); a.gain.setValueAtTime(g, t + d * 0.85); a.gain.linearRampToValueAtTime(0, t + d + 0.7); o.connect(a); a.connect(k < 0 ? tr.padL : tr.padR); o.start(t); o.stop(t + d + 0.75); o.onended = () => { o.disconnect(); a.disconnect(); }; });
  }
  let theme = null; const bossTheme = () => (theme ??= renderBossTheme((n, i) => rawOf('b', n, i)).then((t) => { for (const [n, i] of bossSamples()) raw.delete('b' + n + i); return t; }));
  function startBoss() {
    const tr = (track = { name: 'boss', out: bus.g(1, bus.music), theme: null, next: 0, from: 0 }); tr.send = tr.out;
    bossTheme().then((t) => { tr.theme = t; tr.next = ctx.currentTime + 0.05; }).catch((e) => console.warn('boss music', e));
  }
  function bossPass(tr) { // plays from tr.from to the end; repeats skip the quiet opening, the old pass rings out over the new one
    const { buffer, loop, end } = tr.theme, s = ctx.createBufferSource(), a = bus.g(BOSS_GAIN, tr.out), lead = tr.from ? 0.02 : 0, t = tr.next - lead; s.buffer = buffer; s.connect(a);
    if (lead) { a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(BOSS_GAIN, t + 0.015); } s.start(t, tr.from - lead); s.onended = () => { s.disconnect(); a.disconnect(); }; tr.next += end - tr.from; tr.from = loop;
  }
  function startMusic(name) {
    const T = TH[name], now = ctx.currentTime; if (track) { const o = track; o.out.gain.cancelScheduledValues(now); o.out.gain.setTargetAtTime(0, now, name === 'boss' ? 0.25 : 0.8); o.dying = now + (name === 'boss' ? 1.8 : 5); setTimeout(() => { try { o.out.disconnect(); o.send.disconnect(); } catch { /* gone */ } }, 6500); track = null; } if (name === 'boss') { startBoss(); return; } if (!T) return;
    const out = bus.g(0, bus.music), send = bus.g(0.32, bus.revM); out.connect(send); out.gain.setValueAtTime(0, now); out.gain.linearRampToValueAtTime(1, now + (2.5));
    const L = {}; for (const k of ['pad', 'arp', 'lead', 'bass', 'ost', 'choir', 'perc']) L[k] = bus.g(1, out);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = T.padF; f.Q.value = 0.4; f.connect(L.pad); const lfo = ctx.createOscillator(), lg = bus.g(T.padF * 0.3); lfo.frequency.value = 0.07; lfo.connect(lg); lg.connect(f.frequency); lfo.start();
    const side = (p) => { if (!ctx.createStereoPanner) return bus.g(1, f); const n = ctx.createStereoPanner(); n.pan.value = p; n.connect(f); return n; };
    // panning before the shared filter keeps width: biquads are per channel
    track = { name, T, out, send, L, padL: side(-0.6), padR: side(0.6), bar: 0, next: now + 0.12, lfo, r: rng(hash(name)), mel: 0 }; L.perc.gain.value = T.base;
  }
  function melody(T, sec, bar, chord) { // deterministic per section+bar, so repeated A sections really repeat
    const r = rng(hash(sec) * 31 + bar * 101 + T.bpm), q = RHY[(r() * RHY.length) | 0], tones = chord.slice(2).map((m) => m % 12), out = []; let p = 70 + ((r() * 7) | 0);
    for (const [s, d] of q) { const strong = s % 8 === 0; let best = p, bd = 99; for (let m = 62; m <= 81; m++) { if (!(strong ? tones : T.scale).includes(m % 12)) continue; const w = Math.abs(m - p) + (m === p ? 1.5 : 0) + r() * 2.5; if (w < bd) { bd = w; best = m; } } p = best; out.push([s, d, p]); p += r() < 0.5 ? -2 : 2; } return out;
  }
  function scheduleBar(tr) {
    const T = tr.T, s16 = 60 / T.bpm / 4, t0 = tr.next, bl = s16 * 16, form = T.form, si = Math.floor(tr.bar / 4) % form.length, sec = form[si], bi = tr.bar % 4, ch = T[sec][bi], r = tr.r, pass = Math.floor(tr.bar / (4 * form.length)); const at = (s) => t0 + s * s16, hum = () => (r() - 0.5) * 0.012, hot = intensity;
    ch.slice(1, 5).forEach((m) => pad(tr, m, t0, bl, 0.085 * T.padG * 2.2));
    // bass
    pad(tr, ch[0], t0, bl, (T.perc === 'war' ? 0.16 : 0.24) * T.padG); if (T.arp === 'harp') note(tr, 'harp', ch[0] + 12, t0, 0.4, 'arp');
    if (T.arp) { const pat = ARP[(hash(sec) + (bi >> 1)) % 3], tn = ch.slice(1), st = T.arp === 'bell' ? 2 : 2, up = T.arp === 'bell' ? 12 : 0; for (let i = 0; i < 8; i++) { if (T.arp === 'bell' ? (i % 2 && r() < 0.55) : r() < 0.07) continue; note(tr, T.arp, tn[pat[i] % tn.length] + up, at(i * st) + Math.abs(hum()), T.arpG * (i % 4 ? 0.72 : 1) * (0.85 + r() * 0.3), 'arp', 0, (pat[i] - 2) * 0.17); } }
    if (T.ost) for (const i of [0, 3, 6, 8, 11, 14]) note(tr, 'spic', ch[1] + (i === 11 ? 7 : 0), at(i), T.ost * (i % 4 ? 0.6 : 1) * (0.9 + r() * 0.2), 'ost', 0, -0.15);
    const sing = T.lead && (sec !== 'A' || pass % 2 === 1 || si === 1) && !(tr.name === 'frost' && bi === 3); if (sing) for (const [s, d, m] of melody(T, sec, bi, ch)) note(tr, T.lead, T.lead === 'brass' ? m - 12 : m, at(s) + 0.01, T.leadG * (0.85 + r() * 0.2), 'lead', d * s16 * 0.92, 0.12);
    if (T.choir && (sec !== 'A' || pass)) ch.slice(2, 5).forEach((m, i) => note(tr, 'choir', m, t0, T.choir * 0.62, 'choir', bl * 0.95, (i - 1) * 0.35));
    const P = T.perc, hit = (k, s, g, rate = 1) => note(tr, k, rate, at(s) + Math.abs(hum()) * 0.5, g, 'perc', 0, k === 'shaker' ? 0.35 : k === 'rim' || k === 'tom' ? -0.3 : 0);
    if (P === 'light') { hit('frame', 0, 0.6); hit('frame', 10, 0.36, 1.1); if (bi % 2) hit('frame', 14, 0.26, 1.2); for (let i = 0; i < 16; i += 2) hit('shaker', i, i % 4 ? 0.3 : 0.16); if (hot > 0.35) { hit('taiko', 0, 0.6); hit('taiko', 6, 0.4, 1.15); hit('tom', 12, 0.4); hit('rim', 4, 0.35); hit('rim', 12, 0.35); } }
    if (P === 'war') { hit('taiko', 0, 0.62); hit('taiko', 6, 0.38, 1.12); hit('taiko', 8, 0.45); hit('tom', 11, 0.4); hit('tom', 14, 0.45, 0.9); if (hot > 0.35) { for (let i = 0; i < 16; i += 2) hit('shaker', i + 1, 0.3); hit('snare', 4, 0.32); hit('snare', 12, 0.36); } }
    if (P === 'march') { hit('taiko', 0, 0.6); hit('frame', 8, 0.5); hit('snare', 4, 0.16); hit('snare', 12, 0.18); hit('snare', 14, 0.12); hit('snare', 15, 0.12); }
    if (bi === 3 && (si + 1) % 2 === 0 && P) hit('cymbal', Math.max(0, 16 - 1.9 / s16), 0.42);
    tr.next += bl; tr.bar++;
  }
  function music(name) { name = TH[name] || name === 'boss' ? name : null; if (name !== 'boss' && name) lastTheme = name; if (want === name) return; want = name; if (ctx) startMusic(name); }
  let lastTheme = 'menu';

  // ---- ambience
  function startAmb(key) {
    const now = ctx.currentTime; if (amb) { const o = amb; o.out.gain.setTargetAtTime(0, now, 0.7); setTimeout(() => { for (const n of o.nodes) try { n.stop(); } catch { /* stopped */ } try { o.out.disconnect(); } catch { /* gone */ } }, 5000); amb = null; } if (!key) return;
    const out = bus.g(0, bus.amb); out.gain.setValueAtTime(0, now); out.gain.linearRampToValueAtTime(1, now + 2.5); const s = ctx.createBufferSource(), a = bus.g(0.4, out); s.buffer = bufOf('l', key === 'frost' || key === 'ember' || key === 'abyss' ? 'bed_' + key : key === 'astral' || key === 'silk' ? 'bed_frost' : 'bed_forest', 0); s.loop = true; s.connect(a); s.start(now); amb = { key, out, nodes: [s], t: 1.5, t2: 4 };
  }
  function ambience(key) { key = ['forest', 'frost', 'ember', 'desert', 'astral', 'abyss', 'silk', 'menu', 'victory', 'boss'].includes(key) ? key : null; if (key === 'boss') return; if (wantAmb === key) return; wantAmb = key; if (ctx) startAmb(key); }
  function updAmb(dt) {
    if (!amb) return; const cam = G.camera ? G.camera.getWorldPosition(_p) : _p.set(0, 0, 0), around = (d, h) => { const a = Math.random() * TAU; return _u.set(cam.x + Math.sin(a) * d, cam.y + h, cam.z + Math.cos(a) * d); };
    if ((amb.t -= dt) < 0) { const k = amb.key; if (k === 'abyss') { if (Math.random() < 0.6) play('amb_whisper', { pos: around(5 + Math.random() * 5, 1), volume: 0.5 + Math.random() * 0.4, rate: 0.7 + Math.random() * 0.3 }); else play('amb_groan', { pos: around(20, -6), volume: 0.9 }); amb.t = 3.5 + Math.random() * 6; } else if (k === 'forest') { play('amb_bird', { pos: around(9 + Math.random() * 16, 5), volume: 0.35 + Math.random() * 0.4, rate: 0.85 + Math.random() * 0.4 }); amb.t = 0.8 + Math.random() * 4.5; } else if (k === 'frost') { play('amb_ice', { pos: around(22, 2), volume: 0.8 }); amb.t = 7 + Math.random() * 12; } else if (k === 'ember') { play('amb_lava', { pos: around(12, -2), volume: 0.8, rate: 0.7 + Math.random() * 0.6 }); amb.t = 0.6 + Math.random() * 2.4; } else amb.t = 5; }
    if ((amb.t2 -= dt) < 0) { if (amb.key === 'forest') play('amb_leaves', { pos: around(12, 4), volume: 0.7 }); amb.t2 = 6 + Math.random() * 9; }
  }

  // ---- background rendering of samples so first use never stalls a frame
  const queue = []; let qi = 0; { const first = ['ui_click', 'ui_hover', 'swing', 'hit_flesh', 'step_grass', 'step_stone', 'step_snow', 'dodge', 'jump', 'land', 'crit']; for (const n of [...first, ...SOUND_NAMES.filter((x) => !first.includes(x))]) for (let i = 0; i < RECIPES[n][0]; i++) queue.push(['s', n, i]); for (const n of Object.keys(INST)) for (const m of INST[n][0]) queue.unshift(['i', n, m]); for (const n of Object.keys(LOOPS)) queue.unshift(['l', n, 0]); for (const [n, m] of bossSamples()) queue.push(['b', n, m]); }
  function work(ms = 6) { const t = performance.now(); while (qi < queue.length && performance.now() - t < ms) { const [k, n, i] = queue[qi++]; if (!bufs.has(k + n + i)) try { rawOf(k, n, i); } catch (e) { console.warn('audio sample', n, e.message); } } }
  const inPage = () => { const tick = () => { work(); if (qi < queue.length) setTimeout(tick, 24); else bossTheme().catch(() => {}); }; setTimeout(tick, 60); }; // fallback: small slices between frames
  if (!dead && !opts.context && typeof setTimeout !== 'undefined') try { // AUDIO_WORKER is the bundled src/audioworker.js, put in by build.mjs
    const url = URL.createObjectURL(new Blob([AUDIO_WORKER], { type: 'text/javascript' })), w = new Worker(url); let done = false;
    const end = (next) => { if (done) return; done = true; w.terminate(); URL.revokeObjectURL(url); next(); };
    w.onmessage = ({ data }) => { if (!data) end(() => bossTheme().catch(() => {})); else if (data[1] && !bufs.has(data[0]) && !raw.has(data[0])) raw.set(data[0], data[1]); };
    w.onerror = () => end(inPage); w.postMessage(queue);
  } catch { inPage(); }

  // ---- public
  function unlock() { if (dead) return; try { if (!ctx) boot(new AC({ latencyHint: 'interactive' })); if (ctx.state === 'suspended' && !(typeof document !== 'undefined' && document.hidden)) ctx.resume()?.catch?.(() => {}); } catch (e) { console.warn('audio disabled', e); dead = true; ctx = null; } }
  function setVolumes(v = {}) { for (const k of ['master', 'music', 'sfx']) if (typeof v[k] === 'number' && v[k] === v[k]) vol[k] = clamp(v[k]); if (!ctx) return; set(bus.master.gain, curve(vol.master)); set(bus.sfx.gain, curve(vol.sfx)); set(bus.music.gain, curve(vol.music) * 0.8); set(bus.amb.gain, curve(vol.sfx) * 0.75); set(bus.revS.gain, curve(vol.sfx)); set(bus.revM.gain, curve(vol.music) * 0.8); }
  let growlT = 4, beatT = 0;
  function update(dt = 0.016) {
    if (!ctx || (ctx.state !== 'running' && !opts.context)) return; const now = ctx.currentTime, playing = G.state === 'playing';
    if (G.camera) { const l = ctx.listener, c = G.camera; c.getWorldPosition(_p); c.getWorldDirection(_f); _u.set(0, 1, 0).applyQuaternion(c.quaternion); if (l.positionX) { const s = (p, v) => { if (v === v) p.setTargetAtTime(v, now, 0.02); }; s(l.positionX, _p.x); s(l.positionY, _p.y); s(l.positionZ, _p.z); s(l.forwardX, _f.x); s(l.forwardY, _f.y); s(l.forwardZ, _f.z); s(l.upX, _u.x); s(l.upY, _u.y); s(l.upZ, _u.z); } else { l.setPosition(_p.x, _p.y, _p.z); l.setOrientation(_f.x, _f.y, _f.z, _u.x, _u.y, _u.z); } }
    intensity = Math.max(bossHeat, intensity - dt * 0.07);
    if (track) { if (track.next < now) track.next = now + 0.06; if (track.name === 'boss') { if (track.theme && track.next < now + 1.1) bossPass(track); } else { let guard = 0; while (track.next < now + 1.1 && guard++ < 2) scheduleBar(track); const T = track.T, k = clamp(T.base + intensity * (1 - T.base) * 1.2); track.L.perc.gain.setTargetAtTime(k, now, 0.5); track.L.ost.gain.setTargetAtTime(0.45 + 0.55 * intensity, now, 0.6); } const duck = G.state === 'paused' || G.state === 'panel' ? 0.5 : 1; bus.music.gain.setTargetAtTime(curve(vol.music) * 0.8 * duck, now, 0.25); bus.revM.gain.setTargetAtTime(curve(vol.music) * 0.8 * duck, now, 0.25); }
    if (playing) {
      if (G.state) updAmb(dt); const pl = G.player;
      if ((growlT -= dt) < 0) { growlT = 2.5 + Math.random() * 4; const es = G.enemies?.list; if (es && pl?.pos) { const c = es.filter((e) => e.alive && !e.isBoss && e.pos && e.pos.distanceToSquared(pl.pos) < 500); const e = c[(Math.random() * c.length) | 0]; if (e) { const t = TYPES[e.type]; play(e.type === 'wolf' && Math.random() < 0.2 ? 'howl' : t ? t[1] : 'growl_goblin', { pos: e.pos, volume: 0.6 }); } } }
      const mx = G.rpg?.stats?.maxHp; if (pl && mx && pl.alive !== false && pl.hp > 0 && pl.hp / mx < 0.25) { if ((beatT -= dt) < 0) { beatT = 0.95; play('heartbeat', { volume: 0.7 }); } }
    } else if (G.state === 'menu' || !G.state) updAmb(dt);
  }

  // ---- gameplay events
  const on = (n, f) => G.events?.on(n, (p) => { if (!dead) f(p || {}); }), heat = (v) => { intensity = Math.min(1, Math.max(intensity, 0.3) + v); };
  on('player:attack', (p) => play(/heavy|spin|slam/.test(p.kind || '') ? 'swing_heavy' : 'swing', { rate: p.kind === 'attack3' ? 0.86 : 1 })); on('player:jump', () => play('jump')); on('player:land', (p) => { const s = Math.abs(p.speed ?? 6); if (s > 2.5) play('land', { volume: clamp(s / 14, 0.25, 1.2) }); }); on('player:dodge', () => play('dodge'));
  on('player:step', (p) => play(RECIPES['step_' + p.surface] ? 'step_' + p.surface : p.surface === 'climb' ? 'climb' : p.surface === 'ice' ? 'step_stone' : p.surface === 'lava' || p.surface === 'ash' ? 'step_dirt' : 'step_stone', { volume: 0.55 }));
  on('player:parry', (p) => { play('parry', { pos: p.pos }); heat(0.2); }); on('player:ability', (p) => play(p.id === 'arrow' ? 'arrow_shoot' : RECIPES[p.id] ? p.id : 'wave')); on('player:hit', (p) => { play(p.blocked ? 'block' : 'hurt'); heat(0.2); }); on('player:death', () => play('player_death')); on('player:heal', (p) => { if ((p.amount ?? 99) >= (G.rpg?.stats?.maxHp ?? 100) * 0.08) play('heal'); });
  on('enemy:hit', (p) => { const e = p.enemy || {}, pos = p.pos || e.pos, t = TYPES[e.type]; if (p.blocked) { play('hit_metal', { pos, volume: 0.6 }); return; } play('hit_' + (t ? t[0] : 'flesh'), { pos, volume: p.crit ? 1.1 : 0.95 }); if (p.crit) play('crit', { pos, volume: 0.8 }); else if (!e.isBoss && Math.random() < 0.4) play(e.type === 'wraith' ? 'growl_wraith' : 'enemy_hurt', { pos, volume: 0.6, rate: /brute|guard|knight/.test(e.type) ? 0.65 : e.type === 'imp' ? 1.7 : e.type === 'goblin' ? 1.25 : 1 }); heat(0.15); });
  on('enemy:death', (p) => { const e = p.enemy || {}; if (e.isBoss) return; const t = TYPES[e.type]; play(t ? t[2] : 'enemy_death', { pos: p.pos || e.pos, rate: e.type === 'goblin' ? 1.2 : 1 }); });
  on('levelup', () => play('levelup')); on('loot', (p) => play('loot_' + (p.item?.rarity || 'common').replace('mythic', 'legendary'))); on('gold', () => play('gold', { volume: 0.8 })); on('equip', () => play('equip')); on('checkpoint', () => play('checkpoint')); on('chest:open', (p) => play('chest', { pos: p.chest?.pos }));
  on('boss:start', () => { bossHeat = 0.75; music('boss'); }); on('boss:phase', (p) => { bossHeat = 1; play('boss_roar', { pos: p.boss?.pos, rate: 0.92 }); }); on('boss:death', (p) => { bossHeat = 0; play('boss_death', { pos: p.boss?.pos }); if (want === 'boss') music(lastTheme); });
  on('ui:respawn', () => { bossHeat = 0; if (want === 'boss') music(lastTheme); }); on('ui:quit', () => { bossHeat = 0; }); on('ui:startlevel', () => { bossHeat = 0; }); on('ui:settings', (p) => setVolumes(p.settings || G.settings || {}));
  if (G.settings) setVolumes(G.settings);
  if (typeof document !== 'undefined' && document.addEventListener && !opts.context) document.addEventListener('visibilitychange', () => { if (!ctx) return; const q = document.hidden ? ctx.suspend() : ctx.resume(); q?.catch?.(() => {}); });
  if (opts.context) boot(opts.context);
  return { unlock, play, music, ambience, setVolumes, update, names: SOUND_NAMES, get context() { return ctx; }, get intensity() { return intensity; }, set intensity(v) { intensity = clamp(v); } };
}
/** Synthesis building blocks for bossmusic.js. seed() makes a render repeatable. */
export const rand = () => R(), seed = (n) => { R = rng(n); };
export { SR, METAL, mk, mtof, rr, hash, nz, tone, modal, voice, lpf, drive, finish };
